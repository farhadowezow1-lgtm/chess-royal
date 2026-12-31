const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { Chess } = require('chess.js');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const ADMIN_SECRET_KEY = "vip777";

app.use(express.static(path.join(__dirname, 'public')));

const rooms = {};

io.on('connection', (socket) => {
    socket.on('joinRoom', ({ roomId, secretKey }) => {
        socket.join(roomId);
        const isAdmin = (secretKey === ADMIN_SECRET_KEY);

        if (!rooms[roomId]) {
            rooms[roomId] = {
                chess: new Chess(),
                players: {}
            };
        }

        const room = rooms[roomId];
        let color = 'spectator';

        if (!room.players.w) {
            room.players.w = socket.id;
            color = 'w';
        } else if (!room.players.b) {
            room.players.b = socket.id;
            color = 'b';
        }

        socket.roomId = roomId;
        socket.playerColor = color;

        socket.emit('init', {
            color: color,
            fen: room.chess.fen(),
            isAdmin: isAdmin
        });

        io.to(roomId).emit('playerCount', Object.keys(room.players).length);
    });

    socket.on('move', ({ from, to, promotion }) => {
        const roomId = socket.roomId;
        if (!roomId || !rooms[roomId]) return;

        const room = rooms[roomId];
        const chess = room.chess;

        if (chess.turn() !== socket.playerColor) return;

        try {
            const targetPiece = chess.get(to);
            const move = chess.move({ from, to, promotion: promotion || 'q' });
            if (move) {
                io.to(roomId).emit('boardUpdate', {
                    fen: chess.fen(),
                    lastMove: {
                        from,
                        to,
                        piece: move.piece,
                        color: move.color,
                        captured: move.captured || null,
                        capturedColor: targetPiece ? targetPiece.color : (move.color === 'w' ? 'b' : 'w')
                    },
                    isCapture: Boolean(move.captured),
                    turn: chess.turn(),
                    isGameOver: chess.isGameOver(),
                    inCheck: chess.inCheck(),
                    isCheckmate: chess.isCheckmate(),
                    isDraw: chess.isDraw()
                });
            }
        } catch (e) {
            // Игнорируем неверный ход
        }
    });

    socket.on('resetGame', () => {
        const roomId = socket.roomId;
        if (!roomId || !rooms[roomId]) return;
        rooms[roomId].chess.reset();
        io.to(roomId).emit('boardUpdate', {
            fen: rooms[roomId].chess.fen(),
            lastMove: null,
            isCapture: false,
            turn: 'w',
            isGameOver: false,
            inCheck: false,
            isCheckmate: false,
            isDraw: false
        });
    });

    socket.on('disconnect', () => {
        const roomId = socket.roomId;
        if (roomId && rooms[roomId]) {
            const room = rooms[roomId];
            if (room.players.w === socket.id) delete room.players.w;
            if (room.players.b === socket.id) delete room.players.b;
            io.to(roomId).emit('playerCount', Object.keys(room.players).length);
        }
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Сервер Royal 3D Chess FX запущен на порту ${PORT}`);
});
