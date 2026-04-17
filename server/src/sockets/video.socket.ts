import type { Server, Socket } from "socket.io";

export function registerVideoSocket(io: Server, socket: Socket) {
  socket.on("join-video", ({ roomId }: { roomId: string }) => {
    socket.join(`video-${roomId}`);
    socket.to(`video-${roomId}`).emit("user-joined-video", { userId: socket.data.user?.id });
  });

  socket.on("video-offer", ({ roomId, offer }: { roomId: string; offer: any }) => {
    socket.to(`video-${roomId}`).emit("video-offer", { offer });
  });

  socket.on("video-answer", ({ roomId, answer }: { roomId: string; answer: any }) => {
    socket.to(`video-${roomId}`).emit("video-answer", { answer });
  });

  socket.on("video-ice-candidate", ({ roomId, candidate }: { roomId: string; candidate: any }) => {
    socket.to(`video-${roomId}`).emit("video-ice-candidate", { candidate });
  });

  socket.on("leave-video", ({ roomId }: { roomId: string }) => {
    socket.leave(`video-${roomId}`);
    socket.to(`video-${roomId}`).emit("user-left-video", { userId: socket.data.user?.id });
  });
}
