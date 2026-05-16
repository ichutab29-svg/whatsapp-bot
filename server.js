const express = require('express');
const cors = require('cors');
const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, {
    cors: { origin: "*", methods: ["GET", "POST"] }
});

const client = new Client({
    authStrategy: new LocalAuth(),
    puppeteer: {
        args: ['--no-sandbox', '--disable-setuid-sandbox']
    }
});

let isReady = false;

// Socket connection
io.on('connection', (socket) => {
    console.log('Client connected to Socket.io');
    if (isReady) {
        socket.emit('whatsapp_ready');
    }
});

// WhatsApp Events
client.on('qr', async (qr) => {
    console.log('QR code received, generating image...');
    try {
        const qrImage = await qrcode.toDataURL(qr);
        io.emit('qr_update', qrImage);
    } catch (err) {
        console.error('Failed to generate QR code', err);
    }
});

client.on('ready', () => {
    console.log('WhatsApp Client is ready!');
    isReady = true;
    io.emit('whatsapp_ready');
});

client.on('disconnected', (reason) => {
    console.log('WhatsApp Client was disconnected', reason);
    isReady = false;
    io.emit('whatsapp_disconnected');
    client.initialize(); // Try to restart
});

// Setup REST API
app.get('/groups', async (req, res) => {
    if (!isReady) return res.status(503).json({ error: 'WhatsApp not ready' });
    try {
        const chats = await client.getChats();
        const groups = chats.filter(c => c.isGroup).map(g => ({
            id: g.id._serialized,
            name: g.name,
            isGroup: g.isGroup,
            participants: g.participants ? g.participants.length : 0
        }));
        res.json({ groups });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to fetch groups' });
    }
});

app.post('/send-message', async (req, res) => {
    if (!isReady) return res.status(503).json({ error: 'WhatsApp not ready' });
    const { number, message } = req.body;
    
    if (!number || !message) return res.status(400).json({ error: 'Missing number or message' });
    
    try {
        await client.sendMessage(number, message);
        console.log(`Message sent to ${number}`);
        res.json({ success: true });
    } catch (err) {
        console.error('Failed to send message', err);
        res.status(500).json({ error: 'Failed to send message' });
    }
});

// Start everything
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`WhatsApp Backend Server running on http://localhost:${PORT}`);
    console.log('Initializing WhatsApp Client...');
    client.initialize();
});
