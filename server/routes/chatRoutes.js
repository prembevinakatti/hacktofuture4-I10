const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware');
const { processChatMessage } = require('../services/chatService');

/**
 * Web-based Chatbot Route (Public)
 */
router.post('/', async (req, res) => {
    try {
        const { message, history } = req.body;
        const safeHistory = Array.isArray(history) ? history.slice(-8) : [];
        const reply = await processChatMessage(message, null, undefined, safeHistory);
        
        return res.json({
            success: true,
            reply
        });
    } catch (error) {
        console.error("Web Chat Route Error:", error.message);
        res.status(500).json({ success: false, reply: "Internal Server Processing Error" });
    }
});

module.exports = router;