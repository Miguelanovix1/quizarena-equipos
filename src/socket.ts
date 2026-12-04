import { io, Socket } from 'socket.io-client';

let socketInstance: Socket | null = null;

export function getSocket(): Socket {
  if (!socketInstance) {
    socketInstance = io({
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 600,
      reconnectionDelayMax: 3000,
      // Start with HTTP polling then upgrade to WebSocket (prevents hangs on iOS Safari & 4G/5G proxies)
      transports: ['polling', 'websocket'],
      upgrade: true,
    });
  }
  return socketInstance;
}
