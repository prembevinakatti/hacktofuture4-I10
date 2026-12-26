const axios = require('axios');

const DEFAULT_CLOUDINARY_CLOUD_NAME = 'dyp7pxrli';
const DEFAULT_CLOUDINARY_UPLOAD_PRESET = 'dbmsproject';

const getMediaProxyUrl = (mediaUrl) => {
    const baseUrl = (process.env.BACKEND_URL || process.env.RENDER_EXTERNAL_URL || process.env.PUBLIC_URL || 'https://jansetu-sekx.onrender.com').replace(/\/$/, '');
    return `${baseUrl}/api/whatsapp/media-proxy?url=${encodeURIComponent(mediaUrl)}`;
};

/**
 * Downloads WhatsApp media from Twilio (which requires HTTP Basic Auth)
 * and stores report photos in Cloudinary so they survive server restarts.
 */
async function processWhatsAppMedia(mediaUrl) {
    if (!mediaUrl) return null;

    let parsedUrl;
    try {
        parsedUrl = new URL(mediaUrl);
    } catch {
        return mediaUrl;
    }

    if (parsedUrl.protocol !== 'https:' || parsedUrl.hostname !== 'api.twilio.com') {
        return mediaUrl;
    }

    try {
        const accountSid = process.env.TWILIO_ACCOUNT_SID;
        const authToken = process.env.TWILIO_AUTH_TOKEN;

        console.log(`📥 Downloading Twilio Media from: ${mediaUrl}`);

        const response = await axios.get(mediaUrl, {
            auth: {
                username: accountSid,
                password: authToken
            },
            responseType: 'arraybuffer',
            timeout: 15000
        });

        const contentType = response.headers['content-type'] || 'image/jpeg';
        if (!contentType.startsWith('image/')) {
            throw new Error(`Unsupported WhatsApp report media type: ${contentType}`);
        }

        const extension = contentType.split('/')[1].split(';')[0] || 'jpg';
        const formData = new FormData();
        formData.append(
            'file',
            new Blob([response.data], { type: contentType }),
            `whatsapp-${Date.now()}.${extension}`
        );
        formData.append('upload_preset', process.env.CLOUDINARY_UPLOAD_PRESET || DEFAULT_CLOUDINARY_UPLOAD_PRESET);

        const cloudName = process.env.CLOUDINARY_CLOUD_NAME || DEFAULT_CLOUDINARY_CLOUD_NAME;
        const uploadResponse = await axios.post(
            `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
            formData,
            { timeout: 20000 }
        );
        const secureUrl = uploadResponse.data?.secure_url;
        if (!secureUrl) throw new Error('Cloudinary did not return a secure image URL');

        console.log('✅ WhatsApp report photo persisted to Cloudinary');
        return secureUrl;
    } catch (err) {
        console.error(
            '❌ Failed to persist WhatsApp media to Cloudinary; using Twilio proxy:',
            err.response?.data?.error?.message || err.message
        );
        return getMediaProxyUrl(mediaUrl);
    }
}

module.exports = { processWhatsAppMedia };
