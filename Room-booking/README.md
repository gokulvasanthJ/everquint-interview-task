# Meeting Room Booking Service

This project is a simple backend service for booking meeting rooms.  
It is written using Node.js, Express and MongoDB.

This is only backend, no frontend included.

## What this project do

- Create meeting rooms
- Book rooms for a time slot
- Prevent overlapping bookings
- Cancel bookings with rules
- Show room utilization report

## Tech used

- Node.js
- Express.js
- MongoDB
- Mongoose

## Main logic

Rooms are stored in one collection and bookings in another collection.  
Each booking refer room using roomId.

While creating booking:
- startTime must be before endTime
- booking time must be between 15 minutes to 4 hours
- booking allowed only on weekdays
- booking allowed only between 8 AM to 8 PM
- overlapping bookings are not allowed

Overlap logic used:
(startA < endB) AND (endA > startB)

## Idempotency

Idempotency-Key header is used to avoid duplicate booking.  
Same key with same email will always return same booking.

MongoDB unique index is used for this.

## Cancel booking

Booking can be cancelled only before 1 hour of start time.  
After cancel, booking status is updated, not deleted.

## APIs

- POST /rooms → create room
- GET /rooms → list rooms
- POST /bookings → create booking
- DELETE /bookings/:id → cancel booking
- GET /reports/utilization → room usage report

## How to run

1. Start MongoDB (replica set)
2. Install packages  
   npm install
3. Run server  
   npm start

Server runs on port 3000.
