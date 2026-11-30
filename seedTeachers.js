const { MongoClient } = require("mongodb");

// Which lessons each teacher teaches (matched by lesson topic)
const assignments = [
    { firstName: "Sarah", lastName: "Johnson", topics: ["Maths", "Science"] },
    { firstName: "David", lastName: "Okafor",  topics: ["English", "Drama"] },
    { firstName: "Priya", lastName: "Patel",   topics: ["Music", "Art"] },
    { firstName: "James", lastName: "Wilson",  topics: ["Football", "Swimming"] },
    { firstName: "Amara", lastName: "Eze",     topics: ["Coding", "Chess"] }
];

async function seedTeachers() {
    const client = new MongoClient(process.env.MONGO_URI);
    await client.connect();
    const db = client.db(process.env.DB_NAME || "theindex");

    // Look up each lesson's _id by its topic
    const lessons = await db.collection("lessons").find({}).toArray();
    const idByTopic = {};
    lessons.forEach(lesson => {
        idByTopic[lesson.topic] = lesson._id;
    });

    const teachers = assignments.map(teacher => ({
        firstName: teacher.firstName,
        lastName: teacher.lastName,
        lessonIds: teacher.topics.map(topic => {
            if (!idByTopic[topic]) throw new Error("Lesson not found: " + topic);
            return idByTopic[topic];
        })
    }));

    await db.collection("teachers").deleteMany({});
    const result = await db.collection("teachers").insertMany(teachers);
    console.log(`Inserted ${result.insertedCount} teachers`);

    await client.close();
}

seedTeachers().catch(err => {
    console.error(err);
    process.exit(1);
});