import { io } from "socket.io-client";

/* global __LOCAL_SOCKET_URL__ */

// Local development connects directly to Socket.IO to avoid Vite's WebSocket
// proxy logging ECONNABORTED when a page closes or navigates.
const socketUrl = import.meta.env.VITE_SOCKET_URL ||
    (import.meta.env.DEV ? __LOCAL_SOCKET_URL__ : window.location.origin);

export const createSocket = () =>
    io(socketUrl, {
        transports: ["websocket"],
        withCredentials: true,
    });
