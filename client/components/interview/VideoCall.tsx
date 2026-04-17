"use client";

import { useEffect, useRef, useState } from "react";
import { Socket } from "socket.io-client";
import { Camera, CameraOff, Mic, MicOff } from "lucide-react";

interface VideoCallProps {
  roomId: string;
  socket: Socket | null;
}

export const VideoCall = ({ roomId, socket }: VideoCallProps) => {
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);

  const [isVideoOn, setIsVideoOn] = useState(true);
  const [isAudioOn, setIsAudioOn] = useState(true);
  const [isRemoteConnected, setIsRemoteConnected] = useState(false);

  const iceServers = {
    iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
  };

  const makingOffer = useRef(false);

  const createPeerConnection = () => {
    const pc = new RTCPeerConnection(iceServers);

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        socket?.emit("video-ice-candidate", { roomId, candidate: event.candidate });
      }
    };

    pc.ontrack = (event) => {
      console.log("Received remote track");
      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = event.streams[0];
        setIsRemoteConnected(true);
      }
    };

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => {
        pc.addTrack(track, localStreamRef.current!);
      });
    }

    pcRef.current = pc;
    return pc;
  };

  useEffect(() => {
    if (!socket) return;

    const startCall = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        localStreamRef.current = stream;
        if (localVideoRef.current) localVideoRef.current.srcObject = stream;

        socket.emit("join-video", { roomId });

        socket.on("user-joined-video", async () => {
          console.log("User joined, initiating offer...");
          const pc = pcRef.current || createPeerConnection();
          if (makingOffer.current) return;
          
          makingOffer.current = true;
          try {
            const offer = await pc.createOffer();
            if (pc.signalingState !== "stable") return;
            await pc.setLocalDescription(offer);
            socket.emit("video-offer", { roomId, offer: pc.localDescription });
          } catch (err) {
            console.error("Failed to create offer:", err);
          } finally {
            makingOffer.current = false;
          }
        });

        socket.on("video-offer", async ({ offer }) => {
          console.log("Received offer, state:", pcRef.current?.signalingState);
          const pc = pcRef.current || createPeerConnection();
          
          if (pc.signalingState !== "stable") {
            // Collision: for simplicity, the person who received the offer wins if they aren't also making one
            if (makingOffer.current) return; 
            await pc.setLocalDescription({ type: "rollback" });
          }
          
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(offer));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            socket.emit("video-answer", { roomId, answer: pc.localDescription });
          } catch (err) {
            console.error("Error handling offer:", err);
          }
        });

        socket.on("video-answer", async ({ answer }) => {
          console.log("Received answer, state:", pcRef.current?.signalingState);
          if (pcRef.current && pcRef.current.signalingState === "have-local-offer") {
            try {
              await pcRef.current.setRemoteDescription(new RTCSessionDescription(answer));
            } catch (err) {
              console.error("Error setting remote answer:", err);
            }
          }
        });

        socket.on("video-ice-candidate", async ({ candidate }) => {
          if (pcRef.current && pcRef.current.remoteDescription) {
            try {
              await pcRef.current.addIceCandidate(new RTCIceCandidate(candidate));
            } catch (e) {
              // Ignore candidates if already closed or invalid state
            }
          }
        });

        socket.on("user-left-video", () => {
          setIsRemoteConnected(false);
          if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
        });
      } catch (err) {
        console.error("Error accessing media devices:", err);
      }
    };

    startCall();

    return () => {
      socket.off("user-joined-video");
      socket.off("video-offer");
      socket.off("video-answer");
      socket.off("video-ice-candidate");
      socket.off("user-left-video");
      localStreamRef.current?.getTracks().forEach((track) => track.stop());
      pcRef.current?.close();
    };
  }, [socket, roomId]);

  const toggleVideo = () => {
    if (localStreamRef.current) {
      const videoTrack = localStreamRef.current.getVideoTracks()[0];
      videoTrack.enabled = !videoTrack.enabled;
      setIsVideoOn(videoTrack.enabled);
    }
  };

  const toggleAudio = () => {
    if (localStreamRef.current) {
      const audioTrack = localStreamRef.current.getAudioTracks()[0];
      audioTrack.enabled = !audioTrack.enabled;
      setIsAudioOn(audioTrack.enabled);
    }
  };

  return (
    <div className="flex flex-col gap-2 p-2 bg-panel border-t border-border mt-auto">
      <div className="relative aspect-video bg-black rounded-lg overflow-hidden group">
        {/* Remote Video */}
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          className="w-full h-full object-cover"
        />
        {!isRemoteConnected && (
          <div className="absolute inset-0 flex items-center justify-center text-muted text-xs bg-black/40">
            Waiting for other participant...
          </div>
        )}

        {/* Local Video - Floating Mini */}
        <div className="absolute bottom-2 right-2 w-1/4 aspect-video bg-neutral-900 rounded-md border border-white/20 overflow-hidden shadow-lg">
          <video
            ref={localVideoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-full object-cover mirror"
          />
        </div>
      </div>

      <div className="flex justify-center gap-4 py-1">
        <button
          onClick={toggleAudio}
          className={`p-2 rounded-full transition-colors ${
            isAudioOn ? "bg-card hover:bg-neutral-800 text-text" : "bg-danger text-white"
          }`}
        >
          {isAudioOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
        </button>
        <button
          onClick={toggleVideo}
          className={`p-2 rounded-full transition-colors ${
            isVideoOn ? "bg-card hover:bg-neutral-800 text-text" : "bg-danger text-white"
          }`}
        >
          {isVideoOn ? <Camera className="w-4 h-4" /> : <CameraOff className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
};
