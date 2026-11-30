# The Index: back-end

Express.js REST API for The Index, an after school classes web app. It uses Node.js and the native MongoDB driver, with the data in MongoDB Atlas.

**Live API:** https://m01134229-the-index.onrender.com
**Front-end repo:** https://github.com/Phosphaino107/index-frontend

## Routes

| Method | Route | What it does |
|---|---|---|
| GET | /lessons | Returns all lessons |
| GET | /search?q=text | Searches topic, location, price and space |
| POST | /orders | Saves a new order (name, phone, items) |
| PUT | /lessons/:id | Updates any field of a lesson, e.g. space |
| GET | /enrolment/:lessonid | Total spaces already bought for a lesson |
| GET | /teachers | Returns all teachers |
| GET | /teachers/:id/lessons | Returns the lessons one teacher teaches |
| GET | /images/<file> | Returns a lesson image, or a 404 error message |

## Middleware

- **Logger:** prints the time, method, URL, status code and duration of every request.
- **Static images:** serves files from the images folder and returns `{"error":"Image not found"}` when the file is missing.

## Run locally

1. `npm install`
2. Create a `.env` file with `MONGO_URI` and `DB_NAME=theindex`
3. `npm run seed` and `npm run seed:teachers`
4. `npm run dev`