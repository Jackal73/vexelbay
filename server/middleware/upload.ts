import multer, { FileFilterCallback } from "multer";
import { ErrorRequestHandler, Request } from "express";

const storage = multer.memoryStorage();

const maxFileSize = 10485760; // 10MB
const invalidFileTypeMessage =
  "Invalid file type. Only image files are allowed";

const fileFilter = (
  req: Request,
  file: Express.Multer.File,
  cb: FileFilterCallback,
): void => {
  if (file.mimetype.startsWith("image/")) {
    cb(null, true);
  } else {
    cb(new Error(invalidFileTypeMessage));
  }
};

export const handleUploadError: ErrorRequestHandler = (
  error,
  _req,
  res,
  next,
): void => {
  if (error instanceof Error && error.message === invalidFileTypeMessage) {
    res.status(400).json({ success: false, message: invalidFileTypeMessage });
    return;
  }
  next(error);
};

export const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: maxFileSize },
});
