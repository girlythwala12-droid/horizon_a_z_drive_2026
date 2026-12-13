import type { ChatMessage, RemotePlayerData } from '../types/game';

export interface MultiplayerCallbacks {
  onInit: (players: RemotePlayerData[], chatHistory: ChatMessage[]) => void;
  onPlayerJoined: (player: RemotePlayerData) => void;
  onPlayerState: (player: RemotePlayerData) => void;
  onPlayerLeft: (id: string) => void;
  onChat?: (msg: ChatMessage) => void;
  onStatusChange: (connected: boolean) => void;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private closedManually = false;
  private latestLocalState: RemotePlayerData | null = null;
  private callbacks: MultiplayerCallbacks;

  constructor(callbacks: MultiplayerCallbacks) {
    this.callbacks = callbacks;
  }

  public connect(initialPlayer: RemotePlayerData) {
    this.closedManually = false;
    this.latestLocalState = initialPlayer;
    this.openSocket();
  }

  private openSocket() {
    if (this.closedManually) return;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;

    try {
      this.ws = new WebSocket(url);
    } catch {
      this.scheduleReconnect();
      return;
    }

    this.ws.onopen = () => {
      this.callbacks.onStatusChange(true);
      if (this.latestLocalState && this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'join', player: this.latestLocalState }));
      }
    };

    this.ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data as string) as {
          type: string;
          players?: RemotePlayerData[];
          chatHistory?: ChatMessage[];
          player?: RemotePlayerData;
          msgId?: string;
          id?: string;
          name?: string;
          text?: string;
          ts?: number;
        };
        if (msg.type === 'init' && msg.players) {
          this.callbacks.onInit(msg.players, msg.chatHistory ?? []);
        } else if (msg.type === 'player:joined' && msg.player) {
          this.callbacks.onPlayerJoined(msg.player);
        } else if (msg.type === 'player:state' && msg.player) {
          this.callbacks.onPlayerState(msg.player);
        } else if (msg.type === 'player:left' && msg.id) {
          this.callbacks.onPlayerLeft(msg.id);
        } else if (msg.type === 'chat' && msg.id && msg.name && msg.text) {
          this.callbacks.onChat?.({
            msgId: msg.msgId ?? `${msg.id}_${msg.ts ?? Date.now()}`,
            id: msg.id,
            name: msg.name,
            text: msg.text,
            ts: msg.ts ?? Date.now(),
          });
        }
      } catch {
        // Ignore invalid JSON
      }
    };

    this.ws.onclose = () => {
      this.callbacks.onStatusChange(false);
      if (!this.closedManually) {
        this.scheduleReconnect();
      }
    };

    this.ws.onerror = () => {
      this.ws?.close();
    };
  }

  private scheduleReconnect() {
    if (this.reconnectTimer !== null) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.openSocket();
    }, 2500);
  }

  public sendState(player: RemotePlayerData) {
    this.latestLocalState = player;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'state', player }));
    }
  }

  public sendChat(text: string) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'chat', text }));
    }
  }

  public disconnect() {
    this.closedManually = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.callbacks.onStatusChange(false);
  }
}
