# Hikvision Raw Webhook Logger

A simple Express.js server designed to capture and log raw webhook data from Hikvision cameras for analysis and debugging purposes.

## 🎯 Purpose

This lightweight webhook server captures **all raw data** sent by Hikvision cameras, including:
- Complete request headers
- All form fields (especially `event_log` JSON data)
- Uploaded images with metadata
- Request timing and processing details

Perfect for understanding the exact format and structure of Hikvision webhook data before implementing complex processing logic.

## 📁 Project Structure

```
Hikvision_webhook/
├── package.json              # Dependencies and scripts
├── server.js                 # Main Express server
├── README.md                 # This file
└── raw_data/
    ├── logs/                 # JSON files with complete request data
    │   └── .gitkeep
    └── images/               # Raw images from webhooks
        └── .gitkeep
```

## 🚀 Quick Start

### 1. Install Dependencies

```bash
cd /home/carrot/Git_Project/face_recognition_watklang/Hikvision_webhook
npm install
```

### 2. Start the Server

```bash
# Production mode
npm start

# Development mode (with auto-restart)
npm run dev
```

The server will start on **port 3002** and create the necessary directories automatically.

### 3. Configure Hikvision Camera

Set your Hikvision camera's webhook URL to:
```
http://your-server-ip:3002/webhook/recieve/httpHosts
```

## ⚙️ MODE Configuration

The server supports two operational modes via the `.env` file:

### 🔒 KEEP Mode (Default)
```bash
MODE=keep
```
- **Saves all data**: JSON logs and images are written to disk
- **Persistent storage**: Perfect for analysis and debugging
- **Use case**: Development, testing, data collection

### 🧹 CLEAN Mode
```bash
MODE=clean
```
- **No data saved**: Processes webhooks but doesn't write files to disk
- **Memory efficient**: Prevents disk space accumulation
- **Use case**: Production monitoring, temporary testing

### Mode Configuration

Create/edit `.env` file:
```bash
PORT=8080
MODE=keep    # or 'clean'
```

**Console Output:**
- Server startup shows current MODE and behavior
- Webhook processing logs indicate if data was saved or skipped
- MODE=clean shows warnings about data not being saved

**Monitoring:**
- Health endpoint (`/health`) shows current mode and file counts
- Cleanup endpoint (`/cleanup`) available for manual file removal

## 📡 API Endpoints

### Webhook Endpoint
- **POST** `/webhook/recieve/httpHosts`
- Accepts multipart form data from Hikvision cameras
- Logs all raw data to JSON files
- Saves uploaded images with metadata

### Health Check
- **GET** `/health`
- Returns server status, current MODE, file counts, and directory information

### Cleanup Endpoint
- **POST** `/cleanup`
- Manually removes all existing log files and images
- Only works when MODE=clean
- Returns cleanup results and statistics

### Info
- **GET** `/`
- Returns basic server information and available endpoints

## 📋 Data Logging

### JSON Log Files
Each webhook request creates a timestamped JSON file in `raw_data/logs/` containing:

```json
{
  "requestId": "req_2025-10-05T16-30-45-123Z",
  "timestamp": "2025-10-05T16:30:45.123Z",
  "method": "POST",
  "url": "/webhook/recieve/httpHosts",
  "headers": {
    "content-type": "multipart/form-data; boundary=...",
    "user-agent": "Hikvision Camera",
    "content-length": "12345"
  },
  "body": {
    "event_log": "{\"serialNo\":123,\"eventType\":\"AccessControllerEvent\"...}"
  },
  "parsedEventLog": {
    "serialNo": 123,
    "eventType": "AccessControllerEvent",
    "AccessControllerEvent": {
      "name": "John Doe",
      "employeeNoString": "12345",
      "statusValue": 0
    }
  },
  "files": [
    {
      "fieldname": "file1",
      "originalname": "image.jpg",
      "mimetype": "image/jpeg",
      "size": 45678
    }
  ],
  "savedImages": [
    {
      "filename": "req_2025-10-05T16-30-45-123Z_0_2025-10-05T16-30-45-456Z.jpg",
      "originalname": "image.jpg",
      "fieldname": "file1",
      "mimetype": "image/jpeg",
      "size": 45678,
      "savedPath": "/path/to/images/filename.jpg"
    }
  ],
  "stats": {
    "bodyFieldCount": 1,
    "fileCount": 1,
    "totalFileSize": 45678
  }
}
```

### Image Files
- Saved to `raw_data/images/` with descriptive names
- Naming format: `{requestId}_{index}_{timestamp}.{ext}`
- Original metadata preserved in JSON logs

## 🔍 Console Output

The server provides detailed console logging for each request:

```
🔔 === NEW HIKVISION WEBHOOK REQUEST ===
📬 Request ID: req_2025-10-05T16-30-45-123Z
🕐 Timestamp: 2025-10-05T16:30:45.123Z
📊 Method: POST
🔗 URL: /webhook/recieve/httpHosts
📋 Content-Type: multipart/form-data; boundary=...
📏 Content-Length: 12345

📝 Form Fields:
  event_log: {"serialNo":123,"eventType":"AccessControllerEvent"...

📋 Parsed Event Log:
{
  "serialNo": 123,
  "eventType": "AccessControllerEvent",
  "AccessControllerEvent": {
    "name": "John Doe",
    "employeeNoString": "12345"
  }
}

📷 Uploaded Files:
  [0] file1: image.jpg
      Type: image/jpeg, Size: 45678 bytes

📁 Saved image: req_2025-10-05T16-30-45-123Z_0_timestamp.jpg (45678 bytes)
✅ Raw data logged to: webhook_2025-10-05T16-30-45-123Z.json
✅ Request req_2025-10-05T16-30-45-123Z processed successfully
```

## 🛠️ Configuration

### Port
Default port is 3002. Change in `server.js`:
```javascript
const PORT = 3002; // Change this line
```

### File Limits
Current limits in `server.js`:
```javascript
limits: {
  fileSize: 10 * 1024 * 1024, // 10MB per file
  fieldSize: 1024 * 1024      // 1MB per form field
}
```

### Storage Paths
Data directories are created automatically:
- Logs: `./raw_data/logs/`
- Images: `./raw_data/images/`

## 🐛 Troubleshooting

### Common Issues

1. **Port Already in Use**
   - Change PORT in server.js
   - Kill existing process: `lsof -ti:3002 | xargs kill`

2. **Permission Errors**
   - Check write permissions for raw_data directory
   - Run with appropriate user permissions

3. **Large File Uploads**
   - Increase fileSize limit in multer configuration
   - Monitor disk space in raw_data directory

### Logs Not Saving
- Check raw_data/logs directory exists and is writable
- Look for error messages in console output
- Verify sufficient disk space

## 🔧 Development

### Adding Features
- Modify `server.js` for additional logging
- Add new endpoints as needed
- Customize data processing logic

### Testing
```bash
# Test health endpoint
curl http://localhost:3002/health

# Test with sample data
curl -X POST http://localhost:3002/webhook/recieve/httpHosts \
  -F "event_log={\"test\":\"data\"}" \
  -F "file=@test-image.jpg"
```

## 📊 Integration

This raw webhook logger complements the main NestJS backend by providing:
- Raw data analysis capabilities
- Debugging information for webhook issues
- Historical data for testing processing logic
- Backup webhook endpoint during development

## 🔒 Security Notes

- This server logs ALL incoming data - use only for development/debugging
- Consider access controls for production environments
- Monitor disk usage as logs and images accumulate
- Raw data may contain sensitive information

## 📝 License

MIT License - See main project for details.