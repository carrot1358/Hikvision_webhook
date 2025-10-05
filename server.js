const express = require('express');
const multer = require('multer');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const winston = require('winston');
require('dotenv').config();

// Configure Winston logger
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp({
      format: 'YYYY-MM-DD HH:mm:ss'
    }),
    winston.format.errors({ stack: true }),
    winston.format.printf(({ timestamp, level, message, stack }) => {
      if (stack) {
        return `${timestamp} [${level.toUpperCase()}]: ${message}\n${stack}`;
      }
      return `${timestamp} [${level.toUpperCase()}]: ${message}`;
    })
  ),
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.printf(({ timestamp, level, message }) => {
          return `${timestamp} [${level}]: ${message}`;
        })
      )
    }),
    new winston.transports.File({
      filename: path.join(__dirname, 'logs', 'webhook.log'),
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.json()
      )
    })
  ]
});

const app = express();
const PORT = process.env.PORT || 3000;

// Configuration from environment variables
const MODE = (process.env.MODE || 'keep').toLowerCase();

// Validate MODE
if (!['keep', 'clean'].includes(MODE)) {
  logger.error(`Invalid MODE: ${process.env.MODE}. Must be 'keep' or 'clean'. Defaulting to 'keep'.`);
  MODE = 'keep';
}

// Create necessary directories
const rawDataDir = path.join(__dirname, 'raw_data');
const logsDir = path.join(rawDataDir, 'logs');
const imagesDir = path.join(rawDataDir, 'images');
const appLogsDir = path.join(__dirname, 'logs');

// Ensure directories exist
[rawDataDir, logsDir, imagesDir, appLogsDir].forEach(dir => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
    logger.info(`Created directory: ${dir}`);
  }
});

// Enable CORS for all routes
app.use(cors());

// Parse JSON bodies
app.use(express.json());

// Configure multer to handle any form fields and files
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB limit
    fieldSize: 1024 * 1024      // 1MB field size limit
  }
});

// Utility function to generate timestamp
function getTimestamp() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

// Utility function to log raw data to file
function logRawData(requestData) {
  if (MODE !== 'keep') {
    logger.info(`Raw data processed but not saved (MODE=${MODE})`);
    return;
  }

  const timestamp = getTimestamp();
  const filename = `webhook_${timestamp}.json`;
  const filepath = path.join(logsDir, filename);

  try {
    fs.writeFileSync(filepath, JSON.stringify(requestData, null, 2));
    logger.info(`Raw data logged to: ${filename}`);
  } catch (error) {
    logger.error(`Failed to log raw data: ${error.message}`);
  }
}

// Utility function to save uploaded images
function saveUploadedImages(files, requestId) {
  const savedFiles = [];

  if (!files || files.length === 0) {
    return savedFiles;
  }

  if (MODE !== 'keep') {
    logger.info(`${files.length} image(s) processed but not saved (MODE=${MODE})`);
    return savedFiles;
  }

  files.forEach((file, index) => {
    try {
      const timestamp = getTimestamp();
      const ext = file.mimetype === 'image/jpeg' ? 'jpg' :
                  file.mimetype === 'image/png' ? 'png' : 'bin';
      const filename = `${requestId}_${index}_${timestamp}.${ext}`;
      const filepath = path.join(imagesDir, filename);

      fs.writeFileSync(filepath, file.buffer);

      const fileInfo = {
        filename,
        originalname: file.originalname,
        fieldname: file.fieldname,
        mimetype: file.mimetype,
        size: file.size,
        savedPath: filepath
      };

      savedFiles.push(fileInfo);
      logger.info(`Saved image: ${filename} (${file.size} bytes)`);
    } catch (error) {
      logger.error(`Failed to save image ${index}: ${error.message}`);
    }
  });

  return savedFiles;
}

// Cleanup function to remove old files
function cleanupOldFiles() {
  if (MODE !== 'clean') {
    logger.info(`Cleanup skipped (MODE=${MODE})`);
    return { cleaned: false, reason: 'MODE is not clean' };
  }

  let cleanedLogs = 0;
  let cleanedImages = 0;
  const results = { cleaned: true, logs: 0, images: 0, errors: [] };

  try {
    // Clean up log files
    if (fs.existsSync(logsDir)) {
      const logFiles = fs.readdirSync(logsDir).filter(file =>
        file.endsWith('.json') && file.startsWith('webhook_')
      );

      logFiles.forEach(file => {
        try {
          const filepath = path.join(logsDir, file);
          fs.unlinkSync(filepath);
          cleanedLogs++;
        } catch (error) {
          results.errors.push(`Failed to delete log ${file}: ${error.message}`);
        }
      });
    }

    // Clean up image files
    if (fs.existsSync(imagesDir)) {
      const imageFiles = fs.readdirSync(imagesDir).filter(file =>
        !file.startsWith('.') && (file.endsWith('.jpg') || file.endsWith('.png') || file.endsWith('.bin'))
      );

      imageFiles.forEach(file => {
        try {
          const filepath = path.join(imagesDir, file);
          fs.unlinkSync(filepath);
          cleanedImages++;
        } catch (error) {
          results.errors.push(`Failed to delete image ${file}: ${error.message}`);
        }
      });
    }

    results.logs = cleanedLogs;
    results.images = cleanedImages;

    logger.info(`Cleanup completed: ${cleanedLogs} logs + ${cleanedImages} images removed`);
    if (results.errors.length > 0) {
      logger.warn(`Cleanup errors: ${results.errors.length} files failed to delete`);
    }

  } catch (error) {
    results.cleaned = false;
    results.errors.push(`Cleanup failed: ${error.message}`);
    logger.error(`Cleanup failed: ${error.message}`);
  }

  return results;
}

// Get file counts for monitoring
function getFileCounts() {
  const counts = { logs: 0, images: 0 };

  try {
    if (fs.existsSync(logsDir)) {
      counts.logs = fs.readdirSync(logsDir).filter(file =>
        file.endsWith('.json') && file.startsWith('webhook_')
      ).length;
    }

    if (fs.existsSync(imagesDir)) {
      counts.images = fs.readdirSync(imagesDir).filter(file =>
        !file.startsWith('.') && (file.endsWith('.jpg') || file.endsWith('.png') || file.endsWith('.bin'))
      ).length;
    }
  } catch (error) {
    logger.error(`Failed to count files: ${error.message}`);
  }

  return counts;
}

// Main webhook endpoint - matches the NestJS route
app.post('/webhook/recieve/httpHosts', upload.any(), (req, res) => {
  const requestId = `req_${getTimestamp()}`;

  logger.info('=== NEW HIKVISION WEBHOOK REQUEST ===');
  logger.info(`Request ID: ${requestId}`);
  logger.info(`Timestamp: ${new Date().toISOString()}`);

  // Log basic request info
  logger.info(`Method: ${req.method}`);
  logger.info(`URL: ${req.originalUrl}`);
  logger.info(`Content-Type: ${req.get('Content-Type')}`);
  logger.info(`Content-Length: ${req.get('Content-Length')}`);

  // Process uploaded files
  const savedImages = saveUploadedImages(req.files, requestId);

  // Log form fields
  logger.info('Form Fields:');
  Object.keys(req.body).forEach(key => {
    const value = req.body[key];
    logger.info(`  ${key}: ${typeof value === 'string' && value.length > 100 ?
      value.substring(0, 100) + '...' : value}`);
  });

  // Special handling for event_log (JSON data from Hikvision)
  let parsedEventLog = null;
  if (req.body.event_log) {
    try {
      parsedEventLog = JSON.parse(req.body.event_log);
      logger.info('Parsed Event Log:');
      logger.info(JSON.stringify(parsedEventLog, null, 2));
    } catch (error) {
      logger.error(`Failed to parse event_log: ${error.message}`);
      logger.info(`Raw event_log: ${req.body.event_log}`);
    }
  }

  // Log files info
  if (req.files && req.files.length > 0) {
    logger.info('Uploaded Files:');
    req.files.forEach((file, index) => {
      logger.info(`  [${index}] ${file.fieldname}: ${file.originalname || 'unnamed'}`);
      logger.info(`      Type: ${file.mimetype}, Size: ${file.size} bytes`);
    });
  } else {
    logger.info('No files uploaded');
  }

  // Prepare comprehensive log data
  const logData = {
    requestId,
    timestamp: new Date().toISOString(),
    method: req.method,
    url: req.originalUrl,
    headers: req.headers,
    body: req.body,
    parsedEventLog,
    files: req.files ? req.files.map(file => ({
      fieldname: file.fieldname,
      originalname: file.originalname,
      mimetype: file.mimetype,
      size: file.size,
      buffer: `<Buffer ${file.size} bytes>` // Don't store actual buffer in JSON
    })) : [],
    savedImages,
    stats: {
      bodyFieldCount: Object.keys(req.body).length,
      fileCount: req.files ? req.files.length : 0,
      totalFileSize: req.files ? req.files.reduce((sum, f) => sum + f.size, 0) : 0
    }
  };

  // Save all data to file
  logRawData(logData);

  logger.info(`Request ${requestId} processed successfully`);
  logger.info('='.repeat(50));

  // Respond to Hikvision
  res.status(200).json({
    status: 'success',
    message: 'Webhook received and logged',
    requestId,
    timestamp: new Date().toISOString(),
    summary: {
      bodyFields: Object.keys(req.body).length,
      filesReceived: req.files ? req.files.length : 0,
      imagesSaved: savedImages.length
    }
  });
});

// Cleanup endpoint for manual file cleanup
app.post('/cleanup', (req, res) => {
  logger.info('Manual cleanup requested');

  const results = cleanupOldFiles();

  res.json({
    status: 'success',
    message: 'Cleanup operation completed',
    mode: MODE,
    results,
    timestamp: new Date().toISOString()
  });
});

// Health check endpoint
app.get('/health', (req, res) => {
  const fileCounts = getFileCounts();

  res.json({
    status: 'healthy',
    server: 'Hikvision Raw Webhook Logger',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    mode: MODE,
    directories: {
      rawData: fs.existsSync(rawDataDir),
      logs: fs.existsSync(logsDir),
      images: fs.existsSync(imagesDir)
    },
    fileCounts,
    config: {
      saveData: MODE === 'keep',
      autoCleanup: MODE === 'clean'
    }
  });
});

// Root endpoint with info
app.get('/', (req, res) => {
  res.json({
    name: 'Hikvision Raw Webhook Logger',
    version: '1.0.0',
    description: 'Simple Express.js server to capture raw Hikvision camera webhook data',
    endpoints: {
      webhook: 'POST /webhook/recieve/httpHosts',
      health: 'GET /health'
    },
    timestamp: new Date().toISOString()
  });
});

// Error handling middleware
app.use((error, req, res, next) => {
  logger.error(`Error processing request: ${error.message}`);
  res.status(500).json({
    status: 'error',
    message: 'Internal server error',
    error: error.message,
    timestamp: new Date().toISOString()
  });
});

// Start server
app.listen(PORT, () => {
  logger.info('Hikvision Raw Webhook Logger Started');
  logger.info(`Server running on port ${PORT}`);
  logger.info(`Webhook endpoint: http://localhost:${PORT}/webhook/recieve/httpHosts`);
  logger.info(`Health check: http://localhost:${PORT}/health`);
  logger.info(`Cleanup endpoint: http://localhost:${PORT}/cleanup`);
  logger.info(`MODE: ${MODE.toUpperCase()} ${MODE === 'keep' ? '(Data will be saved)' : '(Data will NOT be saved)'}`);
  logger.info(`Raw data directory: ${rawDataDir}`);

  if (MODE === 'clean') {
    logger.warn('CLEAN MODE: Files will not be saved. Use cleanup endpoint to remove existing files.');
  } else {
    logger.info('KEEP MODE: All webhook data and images will be saved to disk.');
  }

  logger.info('='.repeat(60));
});

// Graceful shutdown
process.on('SIGINT', () => {
  logger.info('Shutting down Hikvision webhook logger...');
  process.exit(0);
});

process.on('SIGTERM', () => {
  logger.info('Received SIGTERM, shutting down...');
  process.exit(0);
});