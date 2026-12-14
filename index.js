cat << 'EOF' > index.js
const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const qrcode = require('qrcode-terminal');
const axios = require('axios');
const pino = require('pino');

const GROQ_API_KEY = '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';
const GROQ_URL = 'https://groq.com' + '/openai/v1/chat/completions';

async function connectToWhatsApp() {
    const { state, saveCreds } = await useMultiFileAuthState('auth_info');
    const { version } = await fetchLatestBaileysVersion();

    const sock = makeWASocket({
        version,
        logger: pino({ level: 'silent' }),
        auth: state,
        browser: ['Ubuntu', 'Chrome', '20.0.04']
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
            console.log('\n--- SCAN QR CODE INI DI WHATSAPP HP ANDA ---');
            qrcode.generate(qr, { small: true });
        }

        if (connection === 'close') {
            const statusCode = (lastDisconnect?.error)?.output?.statusCode;
            const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
            console.log('Koneksi terputus (Kode:', statusCode, '), mencoba menghubungkan kembali...', shouldReconnect);
            if (shouldReconnect) {
                connectToWhatsApp();
            }
        } else if (connection === 'open') {
            console.log('✅ Bot WhatsApp (Groq AI) Berhasil Terhubung dan Siap!');
        }
    });

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify') return;

        for (const msg of messages) {
            if (!msg.message || msg.key.remoteJid === 'status@broadcast') continue;
            if (msg.key.remoteJid.endsWith('@g.us')) continue;

            const textMessage = msg.message?.conversation ||
                                msg.message?.extendedTextMessage?.text ||
                                msg.message?.imageMessage?.caption;

            if (!textMessage) continue;

            const sender = msg.key.remoteJid;
            console.log(`\n📩 Pesan dari ${sender}: "${textMessage}"`);

            try {
                console.log('⚡ Memproses balasan via Groq Cloud API...');
                const response = await axios.post(
                    GROQ_URL,
                    {
                        model: 'llama-3.3-70b-versatile',
                        messages: [
                            {
                                role: 'system',
                                content: 'Jawab pesan secara singkat, ramah, dan sopan dalam bahasa Indonesia.'
                            },
                            {
                                role: 'user',
                                content: textMessage
                            }
                        ],
                        max_tokens: 150
                    },
                    {
                        headers: {
                            'Authorization': `Bearer ${GROQ_API_KEY}`,
                            'Content-Type': 'application/json'
                        }
                    }
                );

                const replyText = response.data.choices[0].message.content;
                console.log(`🤖 Balasan AI: ${replyText}`);

                await sock.sendMessage(sender, { text: replyText }, { quoted: msg });
                console.log('🚀 Balasan berhasil terkirim!');
            } catch (err) {
                console.error('❌ Error Groq API / WhatsApp:', err.response?.data || err.message);
            }
        }
    });
}

connectToWhatsApp();
EOF
