const { MongoClient } = require('mongodb');

const MONGODB_URI = process.env.MONGODB_URI;
const RESEND_API_KEY = process.env.RESEND_API_KEY;
const RECIPIENT_EMAIL = process.env.RECIPIENT_EMAIL;
const FROM_EMAIL = process.env.RESEND_FROM_EMAIL || 'JANARAL Contact Bot <onboarding@resend.dev>';
const DB_NAME = 'janaral_db';

let cachedClient = null;

async function connectToDatabase() {
    if (cachedClient) return cachedClient;
    const client = new MongoClient(MONGODB_URI);
    await client.connect();
    cachedClient = client;
    return client;
}

function escapeHtml(value = '') {
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

module.exports = async (req, res) => {
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
    res.setHeader('Access-Control-Allow-Headers', 'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version');

    if (req.method === 'OPTIONS') {
        res.status(200).end();
        return;
    }

    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
    }

    const { fullName, clearanceCode, email, divisionSelect, message } = req.body || {};

    if (!fullName || !clearanceCode || !email || !divisionSelect || !message) {
        return res.status(400).json({ error: 'All fields are required.' });
    }

    try {
        const client = await connectToDatabase();
        const db = client.db(DB_NAME);
        const collection = db.collection('contacts');

        // Insert into MongoDB Atlas Database
        await collection.insertOne({
            fullName,
            clearanceCode,
            email: email.toLowerCase(),
            divisionSelect,
            message,
            createdAt: new Date()
        });

        // Send Email notification via Resend API
        let emailSent = false;
        let emailErrorMessage = null;

        try {
            if (!RESEND_API_KEY || !RECIPIENT_EMAIL) {
                throw new Error('Missing RESEND_API_KEY or RECIPIENT_EMAIL environment variable.');
            }

            const response = await fetch('https://api.resend.com/emails', {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${RESEND_API_KEY}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    from: FROM_EMAIL,
                    to: [RECIPIENT_EMAIL],
                    reply_to: email,
                    subject: `New Strategic Contact: ${fullName} (${clearanceCode})`,
                    html: `
                        <div style="font-family: Arial, sans-serif; padding: 20px; background-color: #0f172a; color: #ffffff; border-radius: 8px;">
                            <h2 style="color: #38bdf8;">New Strategic Contact Dispatch</h2>
                            <p>An encrypted transmission has been received from the landing page:</p>
                            <hr style="border-color: #334155;">
                            <p><strong>Officer Name:</strong> ${escapeHtml(fullName)}</p>
                            <p><strong>Clearance Tag:</strong> ${escapeHtml(clearanceCode)}</p>
                            <p><strong>Institutional Email:</strong> ${escapeHtml(email)}</p>
                            <p><strong>Target Division:</strong> ${escapeHtml(divisionSelect)}</p>
                            <p><strong>Proposal Brief:</strong><br>${escapeHtml(message).replace(/\n/g, '<br>')}</p>
                            <p style="color: #94a3b8; font-size: 12px; margin-top: 20px;">Saved to MongoDB Atlas Cloud Database ('contacts' collection).</p>
                        </div>
                    `
                })
            });

            if (!response.ok) {
                const errText = await response.text();
                throw new Error(`Resend API ${response.status}: ${errText}`);
            }

            emailSent = true;
        } catch (emailError) {
            emailErrorMessage = emailError.message;
            console.error('Failed to send contact notification email via Resend:', emailError);
        }

        return res.status(200).json({
            success: true,
            emailSent,
            ...(emailErrorMessage && { emailError: emailErrorMessage }),
            message: 'Secure dispatch successfully transmitted!'
        });
    } catch (error) {
        console.error('Database error:', error);
        return res.status(500).json({ error: 'Internal server error. Please try again later.' });
    }
};