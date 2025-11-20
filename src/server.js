require('dotenv').config();
const express = require('express');
const http = require('http');
const cors = require('cors');
const path = require('path');
const { Server } = require('socket.io');
const { randomUUID } = require('crypto');

const PORT = Number(process.env.PORT) || 3000;
const QUIZ_DURATION_MS = sanitizeDuration(process.env.QUIZ_DURATION_MS, 10_000);
const QUESTION = {
  question: 'What is the capital of France?',
  options: ['Paris', 'Berlin', 'Rome'],
  correctAnswer: 'Paris',
};

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
});

const sessions = new Map();
const socketToSession = new Map();

app.post('/session/create', (req, res) => {
  const sessionId = randomUUID().slice(0, 6);
  sessions.set(sessionId, {
    id: sessionId,
    players: new Map(),
    answers: {},
    quizActive: false,
    timer: null,
    endsAt: null,
  });

  res.json({ sessionId });
});

io.on('connection', (socket) => {
  socket.on('join_session', (payload, callback) => {
    const { sessionId, playerId, name, isAdmin = false } = payload || {};
    const session = sessions.get(sessionId);

    if (!session) {
      return handleAck(callback, { ok: false, message: 'Session not found' });
    }
    if (!playerId || !name) {
      return handleAck(callback, { ok: false, message: 'playerId and name are required' });
    }

    session.players.set(playerId, {
      playerId,
      name,
      socketId: socket.id,
      isAdmin: Boolean(isAdmin),
    });

    socket.join(sessionId);
    socketToSession.set(socket.id, { sessionId, playerId });

    io.to(sessionId).emit('players_update', {
      players: serializePlayers(session.players),
    });

    handleAck(callback, {
      ok: true,
      sessionId,
      playerId,
      players: serializePlayers(session.players),
    });
  });

  socket.on('start_quiz', (payload, callback) => {
    const { sessionId, playerId } = payload || {};
    const session = sessions.get(sessionId);

    if (!session) {
      return handleAck(callback, { ok: false, message: 'Session not found' });
    }
    const player = session.players.get(playerId);
    if (!player || !player.isAdmin) {
      return handleAck(callback, { ok: false, message: 'Only the admin can start the quiz' });
    }
    if (session.quizActive) {
      return handleAck(callback, { ok: false, message: 'Quiz already running' });
    }

    startQuiz(sessionId);
    handleAck(callback, { ok: true });
  });

  socket.on('submit_answer', (payload, callback) => {
    const { sessionId, playerId, answer } = payload || {};
    const session = sessions.get(sessionId);

    if (!session) {
      return handleAck(callback, { ok: false, message: 'Session not found' });
    }
    if (!session.quizActive) {
      return handleAck(callback, { ok: false, message: 'Quiz is not active' });
    }
    if (!session.players.has(playerId)) {
      return handleAck(callback, { ok: false, message: 'Player not part of this session' });
    }
    if (!answer) {
      return handleAck(callback, { ok: false, message: 'Answer is required' });
    }
    if (session.answers[playerId]) {
      return handleAck(callback, { ok: false, message: 'Answer already submitted' });
    }

    session.answers[playerId] = answer;

    handleAck(callback, { ok: true });

    const totalPlayers = session.players.size;
    const submittedPlayers = Object.keys(session.answers).length;
    if (submittedPlayers === totalPlayers) {
      finishQuiz(sessionId);
    } else {
      io.to(sessionId).emit('answers_update', { submittedPlayers, totalPlayers });
    }
  });

  socket.on('disconnect', () => {
    const meta = socketToSession.get(socket.id);
    if (!meta) return;

    const { sessionId, playerId } = meta;
    const session = sessions.get(sessionId);
    socketToSession.delete(socket.id);

    if (!session) return;

    session.players.delete(playerId);
    delete session.answers[playerId];

    if (session.players.size === 0) {
      cleanupSession(sessionId);
      return;
    }

    io.to(sessionId).emit('players_update', {
      players: serializePlayers(session.players),
    });

    if (session.quizActive && Object.keys(session.answers).length === session.players.size) {
      finishQuiz(sessionId);
    }
  });
});

function handleAck(callback, payload) {
  if (typeof callback === 'function') {
    callback(payload);
  }
}

function serializePlayers(players) {
  return Array.from(players.values()).map(({ playerId, name, isAdmin }) => ({
    playerId,
    name,
    isAdmin,
  }));
}

function startQuiz(sessionId) {
  const session = sessions.get(sessionId);
  if (!session) return;

  session.quizActive = true;
  session.answers = {};
  session.endsAt = Date.now() + QUIZ_DURATION_MS;

  session.timer = setTimeout(() => finishQuiz(sessionId), QUIZ_DURATION_MS);

  io.to(sessionId).emit('quiz_started', {
    question: QUESTION.question,
    options: QUESTION.options,
    durationMs: QUIZ_DURATION_MS,
    endsAt: session.endsAt,
  });
}

function finishQuiz(sessionId) {
  const session = sessions.get(sessionId);
  if (!session || !session.quizActive) return;

  clearTimeout(session.timer);
  session.timer = null;
  session.quizActive = false;

  io.to(sessionId).emit('quiz_result', {
    correctAnswer: QUESTION.correctAnswer,
    answers: session.answers,
  });

  cleanupSession(sessionId);
}

function cleanupSession(sessionId) {
  const session = sessions.get(sessionId);
  if (!session) return;

  if (session.timer) {
    clearTimeout(session.timer);
  }
  sessions.delete(sessionId);
}

function sanitizeDuration(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

server.listen(PORT, () => {
  console.log(`Quiz server running on http://localhost:${PORT}`);
});

