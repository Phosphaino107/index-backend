const express = require("express");
const cors = require("cors");
const path = require("path");
const { MongoClient, ObjectId } = require("mongodb");

const app = express();
app.use(cors());
app.use(express.json());

// ---------- Middleware 1: logger ----------
// Prints one line per request once the response has been sent:
// time | method + url | status code | how long it took
app.use((req, res, next) => {
    const start = Date.now();
    res.on("finish", () => {
        console.log(
            `${new Date().toISOString()} | ${req.method} ${req.originalUrl} | ${res.statusCode} | ${Date.now() - start}ms`
        );
    });
    next();
});

// ---------- Middleware 2: static images ----------
// If the file exists in the images folder, it is sent back.
// If it doesn't, express.static passes the request on and the next handler returns an error.
app.use("/images", express.static(path.join(__dirname, "images")));
app.use("/images", (req, res) => {
    res.status(404).json({ error: "Image not found" });
});

let db;

// ---------- Routes ----------

// Simple message at the base address
app.get("/", (req, res) => {
    res.json({
        message: "The Index API is running",
        routes: [
            "/lessons",
            "/search?q=",
            "/orders",
            "/lessons/:id",
            "/enrolment/:lessonid",
            "/teachers",
            "/teachers/:id/lessons"
        ]
    });
});

// GET all lessons
app.get("/lessons", async (req, res) => {
    try {
        const lessons = await db.collection("lessons").find({}).toArray();
        res.json(lessons);
    } catch (err) {
        res.status(500).json({ error: "Could not load lessons" });
    }
});

// GET search: /search?q=text
// Matches the text anywhere in topic, location, price or space (any attribute)
app.get("/search", async (req, res) => {
    try {
        const q = (req.query.q || "").trim();

        // No search text: return every lesson
        if (q === "") {
            const all = await db.collection("lessons").find({}).toArray();
            return res.json(all);
        }

        // Escape special characters so the text is searched literally
        const safe = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

        // Turns a field (even a number) into text and checks it for the search text, ignoring case
        const contains = (field) => ({
            $regexMatch: { input: { $toString: field }, regex: safe, options: "i" }
        });

        const lessons = await db.collection("lessons").find({
            $expr: {
                $or: [
                    contains("$topic"),
                    contains("$location"),
                    contains("$price"),
                    contains("$space")
                ]
            }
        }).toArray();

        res.json(lessons);
    } catch (err) {
        res.status(500).json({ error: "Could not search lessons" });
    }
});

// GET enrolment: how many spaces have already been bought for one lesson
// Adds up "spaces" from every order item that has this lesson's id
app.get("/enrolment/:lessonid", async (req, res) => {
    try {
        if (!ObjectId.isValid(req.params.lessonid)) {
            return res.status(400).json({ error: "Invalid lesson id" });
        }
        const lessonObjectId = new ObjectId(req.params.lessonid);
        const lessonId = lessonObjectId.toString();   // orders store the id as text

        const lesson = await db.collection("lessons").findOne({ _id: lessonObjectId });
        if (!lesson) {
            return res.status(404).json({ error: "Lesson not found" });
        }

        const totals = await db.collection("orders").aggregate([
            { $unwind: "$items" },                          // one document per order item
            { $match: { "items.lessonId": lessonId } },     // keep items for this lesson
            { $group: { _id: null, enrolment: { $sum: "$items.spaces" } } }
        ]).toArray();

        const enrolment = totals.length > 0 ? totals[0].enrolment : 0;
        res.json({ lessonId: lessonId, topic: lesson.topic, enrolment: enrolment });
    } catch (err) {
        res.status(500).json({ error: "Could not work out the enrolment" });
    }
});

// GET all teachers
app.get("/teachers", async (req, res) => {
    try {
        const teachers = await db.collection("teachers")
            .find({})
            .sort({ lastName: 1, firstName: 1 })
            .toArray();
        res.json(teachers);
    } catch (err) {
        res.status(500).json({ error: "Could not load teachers" });
    }
});

// GET every lesson taught by one teacher
app.get("/teachers/:id/lessons", async (req, res) => {
    try {
        if (!ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ error: "Invalid teacher id" });
        }
        const teacher = await db.collection("teachers").findOne({ _id: new ObjectId(req.params.id) });
        if (!teacher) {
            return res.status(404).json({ error: "Teacher not found" });
        }
        const lessons = await db.collection("lessons")
            .find({ _id: { $in: teacher.lessonIds } })
            .toArray();
        res.json(lessons);
    } catch (err) {
        res.status(500).json({ error: "Could not load the teacher's lessons" });
    }
});

// POST a new order
// Body: { "name": "Ada", "phone": "0123456789", "items": [ { "lessonId": "...", "spaces": 2 } ] }
app.post("/orders", async (req, res) => {
    try {
        const { name, phone, items } = req.body;
        if (!name || !phone || !Array.isArray(items) || items.length === 0) {
            return res.status(400).json({ error: "name, phone and items are required" });
        }
        const order = { name, phone, items, createdAt: new Date() };
        const result = await db.collection("orders").insertOne(order);
        res.status(201).json({ message: "Order saved", insertedId: result.insertedId });
    } catch (err) {
        res.status(500).json({ error: "Could not save order" });
    }
});

// PUT update any attribute of a lesson, e.g. { "space": 3 }
app.put("/lessons/:id", async (req, res) => {
    try {
        if (!ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ error: "Invalid lesson id" });
        }
        const changes = { ...req.body };
        delete changes._id;
        if (Object.keys(changes).length === 0) {
            return res.status(400).json({ error: "Nothing to update" });
        }
        const result = await db.collection("lessons").updateOne(
            { _id: new ObjectId(req.params.id) },
            { $set: changes }
        );
        if (result.matchedCount === 0) {
            return res.status(404).json({ error: "Lesson not found" });
        }
        res.json({ message: "Lesson updated", modifiedCount: result.modifiedCount });
    } catch (err) {
        res.status(500).json({ error: "Could not update lesson" });
    }
});

// ---------- Start: connect to Atlas first, then listen ----------
async function start() {
    const client = new MongoClient(process.env.MONGO_URI);
    await client.connect();
    db = client.db(process.env.DB_NAME || "theindex");
    console.log("Connected to MongoDB Atlas");

    const port = process.env.PORT || 3000;
    app.listen(port, () => console.log(`Server running on port ${port}`));
}

start().catch(err => {
    console.error("Failed to start:", err);
    process.exit(1);
});