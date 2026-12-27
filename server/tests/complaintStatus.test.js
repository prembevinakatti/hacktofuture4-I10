const test = require('node:test');
const assert = require('node:assert/strict');
const Complaint = require('../models/Complaint');
const { updateComplaintStatus } = require('../controllers/complaintController');

test('progress photos keep complaints in progress and cannot resolve them', async () => {
  const originalFindById = Complaint.findById;
  const complaint = {
    department: 'Sanitation',
    status: 'Assigned',
    save: async function () {
      this.saved = true;
    },
  };
  Complaint.findById = () => ({ populate: async () => complaint });

  const response = {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };

  try {
    await updateComplaintStatus({
      params: { id: 'complaint-id' },
      body: { status: 'In Progress', progressImageUrl: 'https://example.com/progress.jpg' },
      user: { role: 'authority', department: 'Sanitation' },
    }, response);

    assert.equal(response.statusCode, 200);
    assert.equal(complaint.status, 'In Progress');
    assert.equal(complaint.progressImageUrl, 'https://example.com/progress.jpg');
    assert.equal(complaint.resolutionImageUrl, undefined);
    assert.equal(complaint.saved, true);

    complaint.saved = false;
    const resolvedResponse = {
      ...response,
      statusCode: 200,
      body: undefined,
    };
    await updateComplaintStatus({
      params: { id: 'complaint-id' },
      body: { status: 'Resolved', progressImageUrl: 'https://example.com/progress.jpg' },
      user: { role: 'authority', department: 'Sanitation' },
    }, resolvedResponse);

    assert.equal(resolvedResponse.statusCode, 400);
    assert.equal(complaint.status, 'In Progress');
    assert.equal(complaint.saved, false);
  } finally {
    Complaint.findById = originalFindById;
  }
});
