import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface PlayerState {
  id: string;
  name: string;
  room: string;
  chatOnly?: boolean;
  playerMode?: string;
  x: number;
  y: number;
  z: number;
  rotY: number;
  speed: number;
  steer: number;
  carLetter: string;
  color: string;
  finish: string;
  rimStyle: string;
  tireStyle: string;
  bumperStyle: string;
  turboStyle: string;
  spoilerStyle: string;
  doors: {
    left: boolean;
    right: boolean;
    trunk: boolean;
    hood: boolean;
  };
  updatedAt: number;
}

interface ChatRecord {
  msgId: string;
  id: string;
  name: string;
  text: string;
  ts: number;
}

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  const players = new Map<string, PlayerState>();
  const sockets = new Map<string, WebSocket>();
  const roomChats = new Map<string, ChatRecord[]>();

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, playersOnline: players.size });
  });

  function broadcastToRoom(room: string, payload: unknown, excludeId?: string) {
    const encoded = JSON.stringify(payload);
    for (const [pid, ws] of sockets.entries()) {
      if (excludeId && pid === excludeId) continue;
      const p = players.get(pid);
      if (p && p.room === room && ws.readyState === WebSocket.OPEN) {
        ws.send(encoded);
      }
    }
  }

  wss.on('connection', (ws) => {
    let clientId = '';

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type: string;
          player?: PlayerState;
          id?: string;
          room?: string;
          text?: string;
        };

        if (msg.type === 'join' && msg.player) {
          const p = msg.player;
          clientId = p.id;
          p.name = String(p.name || 'Driver').trim().slice(0, 24) || 'Driver';
          p.room = String(p.room || 'HORIZON1').trim().slice(0, 20) || 'HORIZON1';
          p.updatedAt = Date.now();
          players.set(clientId, p);
          sockets.set(clientId, ws);

          // Send current visible room roster + recent chat history to newly joined player
          const roomPlayers: PlayerState[] = [];
          for (const other of players.values()) {
            if (other.room === p.room && other.id !== clientId && !other.chatOnly) {
              roomPlayers.push(other);
            }
          }
          const chatHistory = roomChats.get(p.room) ?? [];
          ws.send(JSON.stringify({ type: 'init', players: roomPlayers, chatHistory }));

          if (!p.chatOnly) {
            broadcastToRoom(p.room, { type: 'player:joined', player: p }, clientId);
          }
        } else if (msg.type === 'state' && msg.player && clientId) {
          const existing = players.get(clientId);
          const room = existing ? existing.room : msg.player.room;
          msg.player.room = room;
          msg.player.updatedAt = Date.now();
          players.set(clientId, msg.player);
          if (!msg.player.chatOnly) {
            broadcastToRoom(room, { type: 'player:state', player: msg.player }, clientId);
          }
        } else if (msg.type === 'chat' && clientId && msg.text) {
          const sender = players.get(clientId);
          const cleanText = String(msg.text).trim().slice(0, 140);
          if (sender && cleanText.length > 0) {
            sender.updatedAt = Date.now();
            const record: ChatRecord = {
              msgId: `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
              id: clientId,
              name: sender.name,
              text: cleanText,
              ts: Date.now(),
            };
            const list = roomChats.get(sender.room) ?? [];
            list.push(record);
            if (list.length > 40) list.splice(0, list.length - 40);
            roomChats.set(sender.room, list);

            broadcastToRoom(sender.room, {
              type: 'chat',
              ...record,
            });
          }
        }
      } catch {
        // Ignore malformed packets
      }
    });

    ws.on('close', () => {
      if (clientId) {
        const leaving = players.get(clientId);
        players.delete(clientId);
        sockets.delete(clientId);
        if (leaving && !leaving.chatOnly) {
          broadcastToRoom(leaving.room, { type: 'player:left', id: clientId });
        }
      }
    });
  });

  // Periodic stale player cleanup
  setInterval(() => {
    const now = Date.now();
    for (const [pid, p] of players.entries()) {
      if (now - p.updatedAt > 60000) {
        players.delete(pid);
        sockets.delete(pid);
        if (!p.chatOnly) {
          broadcastToRoom(p.room, { type: 'player:left', id: pid });
        }
      }
    }
  }, 15000);

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  server.listen(port, '0.0.0.0', () => {
    console.log(`Horizon A-Z Drive server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
