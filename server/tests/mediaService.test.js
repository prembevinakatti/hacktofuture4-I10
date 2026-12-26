const test = require('node:test');
const assert = require('node:assert/strict');
const axios = require('axios');
const { processWhatsAppMedia } = require('../services/mediaService');

test('WhatsApp report photos are persisted to Cloudinary and return a durable URL', async () => {
    const originalGet = axios.get;
    const originalPost = axios.post;
    const originalSid = process.env.TWILIO_ACCOUNT_SID;
    const originalToken = process.env.TWILIO_AUTH_TOKEN;
    const originalCloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const originalPreset = process.env.CLOUDINARY_UPLOAD_PRESET;
    let cloudinaryRequest;

    process.env.TWILIO_ACCOUNT_SID = 'test-account';
    process.env.TWILIO_AUTH_TOKEN = 'test-token';
    process.env.CLOUDINARY_CLOUD_NAME = 'test-cloud';
    process.env.CLOUDINARY_UPLOAD_PRESET = 'test-preset';
    axios.get = async (url, options) => {
        assert.equal(url, 'https://api.twilio.com/test-media');
        assert.equal(options.auth.username, 'test-account');
        assert.equal(options.auth.password, 'test-token');
        return {
            data: Buffer.from('test image bytes'),
            headers: { 'content-type': 'image/jpeg' },
        };
    };
    axios.post = async (url, body, options) => {
        cloudinaryRequest = { url, body, options };
        return { data: { secure_url: 'https://res.cloudinary.com/test-cloud/image/upload/test.jpg' } };
    };

    try {
        const imageUrl = await processWhatsAppMedia('https://api.twilio.com/test-media');
        assert.equal(imageUrl, 'https://res.cloudinary.com/test-cloud/image/upload/test.jpg');
        assert.equal(cloudinaryRequest.url, 'https://api.cloudinary.com/v1_1/test-cloud/image/upload');
        assert.equal(cloudinaryRequest.body.get('upload_preset'), 'test-preset');
        assert.equal(cloudinaryRequest.body.get('file').type, 'image/jpeg');
    } finally {
        axios.get = originalGet;
        axios.post = originalPost;
        if (originalSid === undefined) delete process.env.TWILIO_ACCOUNT_SID;
        else process.env.TWILIO_ACCOUNT_SID = originalSid;
        if (originalToken === undefined) delete process.env.TWILIO_AUTH_TOKEN;
        else process.env.TWILIO_AUTH_TOKEN = originalToken;
        if (originalCloudName === undefined) delete process.env.CLOUDINARY_CLOUD_NAME;
        else process.env.CLOUDINARY_CLOUD_NAME = originalCloudName;
        if (originalPreset === undefined) delete process.env.CLOUDINARY_UPLOAD_PRESET;
        else process.env.CLOUDINARY_UPLOAD_PRESET = originalPreset;
    }
});
