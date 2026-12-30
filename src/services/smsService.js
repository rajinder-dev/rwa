exports.sendSMS = async (phone, message) => {
  console.log(`📱 SMS Sent to ${phone}: ${message}`);
  return true;
};
