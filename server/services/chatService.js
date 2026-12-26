const axios = require('axios');
const Complaint = require('../models/Complaint');

const getGreetingReply = (message) => {
    const normalizedMessage = (message || '')
        .toLowerCase()
        .trim()
        .replace(/[.!?,]+$/g, '')
        .replace(/\s+/g, ' ');

    if (/^(hi|hello|hey|hiya|yo)( there)?$/.test(normalizedMessage)) {
        return "👋 Hello! I'm JanSetu. You can describe a civic issue to report it, ask me for city stats, or type 'status' to track your reports.";
    }

    if (/^good (morning|afternoon|evening)$/.test(normalizedMessage)) {
        return "👋 Good day! I'm JanSetu. Describe a civic issue if you'd like to report one, or ask me about city stats.";
    }

    if (/^(how are you|how are you doing)$/.test(normalizedMessage)) {
        return "I'm here and ready to help! You can report a civic issue, ask about city stats, or type 'status' to track your reports.";
    }

    if (/^(thanks|thank you|thx)$/.test(normalizedMessage)) {
        return "You're welcome! I'm here if you need help with a civic issue.";
    }

    return null;
};

const isConversationalQuery = (message) => {
    const text = (message || '')
        .toLowerCase()
        .trim()
        .replace(/[.!?,]+$/g, '')
        .replace(/\s+/g, ' ');
    return /^(?:(?:total|overall|citywide)\s+)?(how many|how much|what|where|which|when|why|can you|could you|do you|is there|are there|tell me|show me|give me|stats\b|summary\b|overview\b|hotspot\b)/.test(text);
};

const buildComplaintSnapshot = (complaints) => {
    const counts = { total: complaints.length, high: 0, medium: 0, low: 0, resolved: 0, pending: 0, inProgress: 0 };
    const departments = {};
    const locations = {};

    for (const complaint of complaints) {
        if (complaint.priority === 'High') counts.high += 1;
        if (complaint.priority === 'Medium') counts.medium += 1;
        if (complaint.priority === 'Low') counts.low += 1;
        if (complaint.status === 'Resolved') counts.resolved += 1;
        if (complaint.status === 'Pending') counts.pending += 1;
        if (complaint.status === 'In Progress') counts.inProgress += 1;

        const department = complaint.department || 'Unassigned';
        departments[department] = (departments[department] || 0) + 1;

        const location = (complaint.location || '').split(',')[0].trim();
        if (location) locations[location] = (locations[location] || 0) + 1;
    }

    const topDepartment = Object.entries(departments).sort((a, b) => b[1] - a[1])[0] || ['None', 0];
    const topLocation = Object.entries(locations).sort((a, b) => b[1] - a[1])[0] || ['Unknown', 0];

    return { ...counts, topDepartment: topDepartment[0], topDepartmentCount: topDepartment[1], topLocation: topLocation[0] };
};

const getRuleBasedReply = (message, snapshot) => {
    const text = (message || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9\s-]/g, ' ').replace(/\s+/g, ' ').trim();
    const asksForCount = /\b(how many|how much|count|number of|total)\b/.test(text);

    if (/\b(high priority|urgent|critical)\b/.test(text) && asksForCount) {
        return `There are ${snapshot.high} high-priority complaints currently recorded.`;
    }
    if (/\b(medium priority|moderate priority)\b/.test(text) && asksForCount) {
        return `There are ${snapshot.medium} medium-priority complaints currently recorded.`;
    }
    if (/\blow priority\b/.test(text) && asksForCount) {
        return `There are ${snapshot.low} low-priority complaints currently recorded.`;
    }
    if (/\b(priority breakdown|priority distribution|complaint priorities)\b/.test(text)) {
        return `Priority breakdown: ${snapshot.high} high, ${snapshot.medium} medium, and ${snapshot.low} low.`;
    }
    if (/\b(resolved|completed|closed)\b/.test(text) && asksForCount) {
        return `${snapshot.resolved} complaints have been resolved.`;
    }
    if (/\b(pending|unassigned)\b/.test(text) && asksForCount) {
        return `${snapshot.pending} complaints are pending.`;
    }
    if (/\b(in progress|being handled|underway)\b/.test(text) && asksForCount) {
        return `${snapshot.inProgress} complaints are currently in progress.`;
    }
    if (asksForCount && /\b(complaints?|reports?|issues?)\b/.test(text)) {
        return `There are ${snapshot.total} complaints currently recorded in JanSetu.`;
    }
    if (/\b(stats|summary|overview|city status)\b/.test(text)) {
        return `City snapshot: ${snapshot.total} total complaints, ${snapshot.high} high priority, ${snapshot.resolved} resolved, and ${snapshot.pending} pending. The busiest department is ${snapshot.topDepartment}.`;
    }
    if (/\b(hotspot|worst area|most complaints by location)\b/.test(text)) {
        return snapshot.topLocation === 'Unknown'
            ? 'There is not enough location data yet to identify a city hotspot.'
            : `The most reported area is ${snapshot.topLocation}.`;
    }
    if (/\b(department|dept|team)\b/.test(text) && /\b(busiest|most|highest|load|complaints?)\b/.test(text)) {
        return `The ${snapshot.topDepartment} department has the most reports (${snapshot.topDepartmentCount}).`;
    }

    return null;
};

const generateAiReply = async (message, snapshot, history = [], channel = 'web') => {
    const apiKey = process.env.GROQ_API_KEY?.trim();
    if (!apiKey) return null;

    const recentHistory = Array.isArray(history)
        ? history.slice(-8).filter(item => ['user', 'assistant'].includes(item?.role) && typeof item?.content === 'string')
            .map(item => ({ role: item.role, content: item.content.slice(0, 1000) }))
        : [];

    const { data } = await axios.post('https://api.groq.com/openai/v1/chat/completions', {
        model: 'openai/gpt-oss-20b',
        messages: [
            {
                role: 'system',
                content: `You are JanSetu, a friendly civic-help assistant. Answer the user's latest message naturally and concisely, using conversation history when relevant. The verified, current city snapshot is ${JSON.stringify(snapshot)}. Treat it as the only source for city statistics: never infer or invent counts, priorities, statuses, departments, or locations. Do not mention statistics unless asked. Never claim a complaint was submitted or create a ticket. When the user wants to report an issue, ${
                    channel === 'whatsapp'
                        ? 'ask them to describe the issue; the WhatsApp flow will then collect an optional photo and GPS location'
                        : 'guide them to sign in to the citizen portal and use the Report Issue form, including its location and details'
                }. For non-civic questions, politely explain that you can help with civic reports and city information.`
            },
            ...recentHistory,
            { role: 'user', content: message }
        ],
        temperature: 0.4,
        max_tokens: 220
    }, {
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        timeout: 10000
    });

    return data.choices?.[0]?.message?.content?.trim() || null;
};

const processChatMessage = async (message, senderPhone = null, coords = { lat: null, lng: null }, history = []) => {
    try {
        const text = (message || '').trim();
        if (!text && !coords?.lat) return 'Welcome to JanSetu. How can I help with a civic issue today?';

        const complaints = await Complaint.find({}, 'priority status department location').lean();
        const snapshot = buildComplaintSnapshot(complaints);

        if (!senderPhone) {
            const greetingReply = getGreetingReply(text);
            if (greetingReply) return greetingReply;

            const ruleBasedReply = getRuleBasedReply(text, snapshot);
            if (ruleBasedReply) return ruleBasedReply;

            if (/\b(pothole|leak|garbage|street ?light|sewage|broken|flood|fallen tree|power outage|traffic signal|report an issue)\b/i.test(text)) {
                return 'I can help you get this reported. Please use the Report Issue form and include what happened and where it is. I will not submit a report or create a ticket from this chat.';
            }
        }

        try {
            const aiReply = await generateAiReply(text, snapshot, history, senderPhone ? 'whatsapp' : 'web');
            if (aiReply) return aiReply;
        } catch (error) {
            console.error('Chat AI reply unavailable:', error.response?.data?.error?.message || error.message);
        }

        const greetingReply = getGreetingReply(text);
        if (greetingReply) return greetingReply;

        const ruleBasedReply = getRuleBasedReply(text, snapshot);
        if (ruleBasedReply) return ruleBasedReply;

        if (/\b(pothole|leak|garbage|street ?light|sewage|broken|flood|fallen tree|power outage|traffic signal|report an issue)\b/i.test(text)) {
            return senderPhone
                ? 'I can help you report that. Please describe the issue, then I will ask you for an optional photo and your GPS location.'
                : 'I can help you get this reported. Please use the Report Issue form and include what happened and where it is. I will not submit a report or create a ticket from this chat.';
        }

        return `I can help with civic reports and city information. JanSetu currently has ${snapshot.total} complaints recorded. Ask about totals, high-priority or resolved reports, departments, or hotspots.`;
    } catch (error) {
        console.error('Chat service failed:', error.message);
        return 'I could not reach the civic information service just now. Please try again in a moment.';
    }
};

module.exports = { processChatMessage, getGreetingReply, isConversationalQuery, buildComplaintSnapshot, getRuleBasedReply };
