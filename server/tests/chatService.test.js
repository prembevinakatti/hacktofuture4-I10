const test = require('node:test');
const assert = require('node:assert/strict');
const axios = require('axios');
const Complaint = require('../models/Complaint');
const {
  buildComplaintSnapshot,
  getGreetingReply,
  getRuleBasedReply,
  isConversationalQuery,
  processChatMessage,
} = require('../services/chatService');

const snapshot = buildComplaintSnapshot([
  { priority: 'High', status: 'Pending', department: 'Water Supply', location: 'Ward 1, North Zone' },
  { priority: 'Low', status: 'Resolved', department: 'Roads', location: 'Ward 2, South Zone' },
  { priority: 'Medium', status: 'In Progress', department: 'Water Supply', location: 'Ward 1, North Zone' },
]);

test('greetings receive a friendly reply', () => {
  assert.match(getGreetingReply('Hello!'), /Hello! I'm JanSetu/);
  assert.match(getGreetingReply('Good morning'), /Good day/);
  assert.equal(getGreetingReply('How many complaints?'), null);
});

test('question detector recognizes complaint-count questions, not issue reports', () => {
  assert.equal(isConversationalQuery('How many complaints are there?'), true);
  assert.equal(isConversationalQuery('Total how many complaints are there.?'), true);
  assert.equal(isConversationalQuery('Which department has the most complaints?'), true);
  assert.equal(isConversationalQuery('There is a pothole outside my home'), false);
});

test('complaint snapshot contains correct totals and leaders', () => {
  assert.deepEqual(snapshot, {
    total: 3,
    high: 1,
    medium: 1,
    low: 1,
    resolved: 1,
    pending: 1,
    inProgress: 1,
    topDepartment: 'Water Supply',
    topDepartmentCount: 2,
    topLocation: 'Ward 1',
  });
});

test('natural-language count questions get live-stat replies', () => {
  assert.match(getRuleBasedReply('How many complaints are there?', snapshot), /3 complaints/);
  assert.match(getRuleBasedReply('Total how many complaints are there.?', snapshot), /3 complaints/);
  assert.match(getRuleBasedReply('How many high priority complaints?', snapshot), /1 high-priority/);
  assert.match(getRuleBasedReply('How many low priority complaints?', snapshot), /1 low-priority/);
  assert.match(getRuleBasedReply('How many resolved reports?', snapshot), /1 complaints have been resolved/);
});

test('department and hotspot questions use the snapshot', () => {
  assert.match(getRuleBasedReply('Which department has the most complaints?', snapshot), /Water Supply.*2/);
  assert.match(getRuleBasedReply('Where is the hotspot?', snapshot), /Ward 1/);
});

test('unrecognized questions are left for the AI/fallback, not classified as reports', () => {
  assert.equal(getRuleBasedReply('Tell me a civic joke', snapshot), null);
});

test('Groq generates WhatsApp replies first with live stats and recent conversation context', async () => {
  const originalApiKey = process.env.GROQ_API_KEY;
  const originalFind = Complaint.find;
  const originalPost = axios.post;
  let groqRequest;

  process.env.GROQ_API_KEY = 'test-groq-key';
  Complaint.find = () => ({ lean: async () => [
    { priority: 'High', status: 'Pending', department: 'Water Supply', location: 'Ward 1, North Zone' },
    { priority: 'Low', status: 'Resolved', department: 'Roads', location: 'Ward 2, South Zone' },
    { priority: 'Medium', status: 'In Progress', department: 'Water Supply', location: 'Ward 1, North Zone' },
  ] });
  axios.post = async (url, body, options) => {
    groqRequest = { url, body, options };
    return { data: { choices: [{ message: { content: 'Groq-crafted answer using the current city data.' } }] } };
  };

  try {
    const reply = await processChatMessage(
      'Total how many complaints are there?',
      'whatsapp:+15551234567',
      undefined,
      [{ role: 'user', content: 'I am checking city reports.' }]
    );

    assert.equal(reply, 'Groq-crafted answer using the current city data.');
    assert.equal(groqRequest.url, 'https://api.groq.com/openai/v1/chat/completions');
    assert.equal(groqRequest.body.model, 'openai/gpt-oss-20b');
    assert.match(groqRequest.body.messages[0].content, /"total":3/);
    assert.match(groqRequest.body.messages[0].content, /WhatsApp flow/);
    assert.deepEqual(groqRequest.body.messages.slice(1), [
      { role: 'user', content: 'I am checking city reports.' },
      { role: 'user', content: 'Total how many complaints are there?' },
    ]);
    assert.equal(groqRequest.options.headers.Authorization, 'Bearer test-groq-key');
  } finally {
    Complaint.find = originalFind;
    axios.post = originalPost;
    if (originalApiKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = originalApiKey;
  }
});
