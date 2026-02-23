import { Server as SocketIOServer } from 'socket.io';

let io: SocketIOServer | null = null;

export function setIO(socketIO: SocketIOServer): void {
  io = socketIO;
}

export function broadcast(event: string, data: unknown): void {
  if (io) {
    io.emit(event, data);
  }
}
