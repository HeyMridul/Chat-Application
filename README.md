# Minimal Real-Time Group Chat

Stack: **Node.js + Express + Socket.IO + React**

This app implements a minimal real-time group chat with:
- REST endpoints to create/list chat rooms
- Socket.IO rooms for joining rooms, sending messages, and broadcasting typing indicators
- In-memory message history (sent to the user when they join)
- Client-side username prompt on first load
- Reconnection handling (auto re-join + history refetch)

## Folder Layout
- `server/` - Express + Socket.IO backend
- `web/` - React frontend

## Run Locally

### 1) Start the backend
```bash
cd server
npm install
npm run dev
```
Backend runs at `http://localhost:3001`.

### 2) Start the frontend
```bash
cd ../web
npm install
npm run dev
```
Frontend runs at `http://localhost:5173`.

## API

Room endpoints:
- `POST /api/rooms` body: `{ "name": "Room name" }`
- `GET /api/rooms` list rooms

Socket events (client <-> server):
- `join` with `{ roomId, username }` (server responds with `room:history`)
- `message` with `{ roomId, body, username }` (server broadcasts `message`)
- `typing` with `{ roomId, isTyping, username }` (broadcasts `typing`)

## Demo / Recording
For submission, record a short screen capture showing:
1. Both apps running
2. Creating a room
3. Sending messages
4. Typing indicator between two clients
