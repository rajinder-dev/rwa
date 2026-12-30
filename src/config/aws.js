const fs = require("fs");
const path = require("path");

const {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} = require("@aws-sdk/client-s3");

const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");

const localEnvironment = true; //process.env.NODE_ENV === "local";

// -------------------------
// S3 Client Init
// -------------------------
const credentials = localEnvironment
  ? {
      credentials: {
        accessKeyId: process.env.SECRET_MANAGER_ACCESS_ID,
        secretAccessKey: process.env.SECRET_MANAGER_ACCESS_KEY,
      },
      region: process.env.AWS_REGION,
    }
  : { region: process.env.AWS_REGION };

const s3 = new S3Client(credentials);

// Local folder base path
const LOCAL_UPLOAD_PATH = path.join(__dirname, "../uploads");

// =====================================================
// 1. UPLOAD FILE (LOCAL OR S3)
// =====================================================
const uploadFileToS3 = async ({ fileBuffer, fileName, folder }) => {
  if (localEnvironment) {
    return uploadFileLocal({ fileBuffer, fileName, folder });
  }

  return uploadFileAWS({ fileBuffer, fileName, folder });
};

// ------- AWS UPLOAD -------
const uploadFileAWS = async ({ fileBuffer, fileName, folder }) => {
  const bucketName = process.env.AWS_S3_BUCKET_NAME;
  const key = `${folder}/${fileName}`;

  try {
    await s3.send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: key,
        Body: fileBuffer,
      })
    );
    return key;
  } catch (error) {
    throw new Error(error.message);
  }
};

// ------- LOCAL UPLOAD -------
const uploadFileLocal = async ({ fileBuffer, fileName, folder }) => {
  try {
    const dirPath = path.join(LOCAL_UPLOAD_PATH, folder);

    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }

    const filePath = path.join(dirPath, fileName);
    fs.writeFileSync(filePath, fileBuffer);

    // Return path similar to S3 key
    return `${folder}/${fileName}`;
  } catch (error) {
    throw new Error("Local Upload Failed: " + error.message);
  }
};

// =====================================================
// 2. GET SIGNED URL (LOCAL OR S3)
// =====================================================
const getSignObjectS3 = async (fileKey) => {
  if (localEnvironment) {
    return getLocalFileURL(fileKey);
  }

  return getAWSSignedUrl(fileKey);
};

// ------- AWS SIGNED URL -------
const getAWSSignedUrl = async (fileKey) => {
  try {
    const signedUrl = await getSignedUrl(
      s3,
      new GetObjectCommand({
        Bucket: process.env.AWS_S3_BUCKET_NAME,
        Key: fileKey,
      }),
      { expiresIn: 3600 }
    );

    return { signedUrl };
  } catch (error) {
    throw new Error("Error generating signed URL: " + error.message);
  }
};

// ------- LOCAL FILE URL -------
const getLocalFileURL = async (fileKey) => {
  const baseUrl = process.env.BASE_URL;
  return {
    signedUrl: `${baseUrl}/uploads/${fileKey}`, // expose using static express
  };
};

// =====================================================
// 3. DELETE FILE (LOCAL OR S3)
// =====================================================
const deleteFileFromS3 = async (fileKey) => {
  if (localEnvironment) {
    return deleteLocalFile(fileKey);
  }

  return deleteAWSFile(fileKey);
};

// ------- AWS DELETE -------
const deleteAWSFile = async (fileKey) => {
  try {
    await s3.send(
      new DeleteObjectCommand({
        Bucket: process.env.AWS_S3_BUCKET_NAME,
        Key: fileKey,
      })
    );

    return { success: true };
  } catch (error) {
    throw new Error("Error deleting file: " + error.message);
  }
};

// ------- LOCAL DELETE -------
const deleteLocalFile = async (fileKey) => {
  try {
    const filePath = path.join(LOCAL_UPLOAD_PATH, fileKey);

    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }

    return { success: true };
  } catch (error) {
    throw new Error("Local file delete failed: " + error.message);
  }
};

module.exports = {
  uploadFileToS3,
  getSignObjectS3,
  deleteFileFromS3,
};
