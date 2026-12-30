// Jest loads this before tests (see package.json "jest.setupFiles").
// Force inline SMTP path so tests never require Redis + BullMQ worker for sendEmail().
process.env.EMAIL_QUEUE_ENABLED = "false";
