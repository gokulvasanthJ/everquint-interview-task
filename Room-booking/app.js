const express = require("express");
const mongoose = require("mongoose");

const app = express();
app.use(express.json());


/* ===================== MongoDB Connection ===================== */
// MongoDB MUST run as replica set
mongoose.connect("mongodb://localhost:27017/room_booking");

/* ===================== Schemas ===================== */

const RoomSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true },
    capacity: Number,
    floor: Number,
    amenities: [String]
  },
  { timestamps: true }
);

const BookingSchema = new mongoose.Schema(
  {
    roomId: { type: mongoose.Schema.Types.ObjectId, ref: "Room" },
    title: String,
    organizerEmail: String,
    startTime: Date,
    endTime: Date,
    status: { type: String, enum: ["confirmed", "cancelled"], default: "confirmed" }
  },
  { timestamps: true }
);

const IdempotencySchema = new mongoose.Schema(
  {
    idempotencyKey: String,
    organizerEmail: String,
    bookingId: mongoose.Schema.Types.ObjectId
  },
  { timestamps: true }
);

IdempotencySchema.index(
  { idempotencyKey: 1, organizerEmail: 1 },
  { unique: true }
);

const Room = mongoose.model("Room", RoomSchema);
const Booking = mongoose.model("Booking", BookingSchema);
const IdempotencyKey = mongoose.model("IdempotencyKey", IdempotencySchema);

/* ===================== Helper Functions ===================== */

function isWorkingHours(start, end) {
  const day = start.getDay(); // 1–5 => Mon–Fri
  const startHour = start.getHours();
  const endHour = end.getHours();
  return day >= 1 && day <= 5 && startHour >= 8 && endHour <= 20;
}

function isValidDuration(start, end) {
  const minutes = (end - start) / (1000 * 60);
  return minutes >= 15 && minutes <= 240;
}

/* ===================== APIs ===================== */

// Create Room
app.post("/rooms", async (req, res) => {
  try {
    const room = await Room.create(req.body);
    res.status(201).json(room);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// List Rooms
app.get("/rooms", async (req, res) => {
  const rooms = await Room.find();
  res.json(rooms);
});

// Create Booking (Transaction)
app.post("/bookings", async (req, res) => {
  const session = await mongoose.startSession();
  const idempotencyKey = req.headers["idempotency-key"];

  try {
    await session.withTransaction(async () => {
      const { roomId, title, organizerEmail, startTime, endTime } = req.body;
      const start = new Date(startTime);
      const end = new Date(endTime);

      if (start >= end)
        throw new Error("startTime must be before endTime");

      if (!isValidDuration(start, end))
        throw new Error("Booking must be between 15 minutes and 4 hours");

      if (!isWorkingHours(start, end))
        throw new Error("Booking outside working hours");

      // Idempotency check
      const existingKey = await IdempotencyKey.findOne({
        idempotencyKey,
        organizerEmail
      }).session(session);

      if (existingKey) {
        const booking = await Booking.findById(existingKey.bookingId);
        return res.json(booking);
      }

      // Overlap check
      const overlap = await Booking.findOne({
        roomId,
        status: "confirmed",
        startTime: { $lt: end },
        endTime: { $gt: start }
      }).session(session);

      if (overlap)
        throw new Error("Time slot already booked");

      const booking = await Booking.create(
        [
          {
            roomId,
            title,
            organizerEmail,
            startTime: start,
            endTime: end
          }
        ],
        { session }
      );

      await IdempotencyKey.create(
        [
          {
            idempotencyKey,
            organizerEmail,
            bookingId: booking[0]._id
          }
        ],
        { session }
      );

      res.status(201).json(booking[0]);
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  } finally {
    session.endSession();
  }
});

// Cancel Booking (1 hour rule)
app.delete("/bookings/:id", async (req, res) => {
  const booking = await Booking.findById(req.params.id);
  if (!booking) return res.status(404).json({ error: "Not found" });

  const now = new Date();
  if (booking.startTime - now < 60 * 60 * 1000) {
    return res.status(400).json({ error: "Cannot cancel within 1 hour of start" });
  }

  booking.status = "cancelled";
  await booking.save();

  res.json({ message: "Booking cancelled" });
});

// Utilization Report
app.get("/reports/utilization", async (req, res) => {
  const report = await Booking.aggregate([
    { $match: { status: "confirmed" } },
    {
      $group: {
        _id: "$roomId",
        totalHours: {
          $sum: {
            $divide: [{ $subtract: ["$endTime", "$startTime"] }, 1000 * 60 * 60]
          }
        }
      }
    }
  ]);

  res.json(report);
});

/* ===================== Server ===================== */

app.listen(3000, () => {
  console.log("Server running on port 3000");
});
