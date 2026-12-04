process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-key-for-integration-suite';

import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Collection } from '../src/models/Collection.js';
import { Video } from '../src/models/Video.js';

let mongoServer;
let app;

before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  app = createApp();
});

after(async () => {
  await mongoose.disconnect();
  if (mongoServer) {
    await mongoServer.stop();
  }
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Collection.deleteMany({}),
    Video.deleteMany({}),
  ]);
});

async function registerAgent(name, email, password = 'Password123!') {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/register').send({ name, email, password });
  assert.equal(res.status, 201);
  return { agent, user: res.body.data.user };
}

test('auth lifecycle, private library isolation, and default Uncategorized collection', async () => {
  const { agent: alice } = await registerAgent('Alice', 'alice@example.com');
  const { agent: bob } = await registerAgent('Bob', 'bob@example.com');

  // Unauthenticated access blocked
  const unauthRes = await request(app).get('/api/videos');
  assert.equal(unauthRes.status, 401);

  // Alice has default Uncategorized collection
  const aliceCols = await alice.get('/api/collections');
  assert.equal(aliceCols.status, 200);
  assert.equal(aliceCols.body.data.collections.length, 1);
  assert.equal(aliceCols.body.data.collections[0].name, 'Uncategorized');
  assert.equal(aliceCols.body.data.collections[0].isDefault, true);

  // Alice creates a video
  const createRes = await alice.post('/api/videos').send({
    url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    title: 'Alice Tutorial Video',
    tags: ['React', ' react ', 'Frontend'],
  });
  assert.equal(createRes.status, 201);
  const aliceVideoId = createRes.body.data.video._id;
  assert.deepEqual(createRes.body.data.video.tags, ['react', 'frontend']);

  // Bob cannot view, update, or delete Alice's video
  assert.equal((await bob.get(`/api/videos/${aliceVideoId}`)).status, 404);
  assert.equal((await bob.patch(`/api/videos/${aliceVideoId}`).send({ title: 'Hacked' })).status, 404);
  assert.equal((await bob.delete(`/api/videos/${aliceVideoId}`)).status, 404);

  // Bob's library is empty
  const bobVideos = await bob.get('/api/videos');
  assert.equal(bobVideos.body.data.items.length, 0);

  // Logout clears cookie
  const logoutRes = await alice.post('/api/auth/logout');
  assert.equal(logoutRes.status, 200);
  const afterLogout = await alice.get('/api/auth/me');
  assert.equal(afterLogout.status, 401);
});

test('duplicate detection, collections management, search, filtering, sorting, and pagination', async () => {
  const { agent } = await registerAgent('Dev User', 'dev@example.com');

  // Create custom collection
  const colRes = await agent.post('/api/collections').send({
    name: 'System Design',
    description: 'Architecture talks',
  });
  assert.equal(colRes.status, 201);
  const sysDesignColId = colRes.body.data.collection._id;

  // Save first video
  const v1 = await agent.post('/api/videos').send({
    url: 'https://www.youtube.com/watch?v=abc12345678',
    title: 'Distributed Systems Deep Dive',
    collectionId: sysDesignColId,
    tags: ['architecture', 'backend'],
    watchStatus: 'Currently Watching',
    progress: 40,
  });
  assert.equal(v1.status, 201);

  // Duplicate URL variant blocked with 409
  const dup = await agent.post('/api/videos').send({
    url: 'https://youtu.be/abc12345678?si=xyz',
    title: 'Duplicate Link',
  });
  assert.equal(dup.status, 409);
  assert.equal(dup.body.error.code, 'DUPLICATE_VIDEO');

  // Save second video in Uncategorized
  const v2 = await agent.post('/api/videos').send({
    url: 'https://vimeo.com/87654321',
    title: 'CSS Grid Mastery',
    tags: ['css', 'frontend'],
    watchStatus: 'Completed',
  });
  assert.equal(v2.status, 201);
  assert.equal(v2.body.data.video.progress, 100);

  // Combined search + filter
  const searchRes = await agent.get('/api/videos').query({
    search: 'Distributed',
    collectionId: sysDesignColId,
    tags: 'backend',
    watchStatus: 'Currently Watching',
  });
  assert.equal(searchRes.status, 200);
  assert.equal(searchRes.body.data.items.length, 1);
  assert.equal(searchRes.body.data.items[0].title, 'Distributed Systems Deep Dive');

  // Pagination & title sort
  const page1 = await agent.get('/api/videos').query({ sort: 'title', page: 1, limit: 1 });
  assert.equal(page1.body.data.items[0].title, 'CSS Grid Mastery');
  assert.equal(page1.body.meta.pagination.totalPages, 2);
  assert.equal(page1.body.meta.pagination.hasNextPage, true);

  // Deleting custom collection moves its videos to Uncategorized
  const delCol = await agent.delete(`/api/collections/${sysDesignColId}`);
  assert.equal(delCol.status, 200);
  assert.equal(delCol.body.data.reassignedVideos, 1);

  const refreshedV1 = await agent.get(`/api/videos/${v1.body.data.video._id}`);
  assert.equal(refreshedV1.body.data.video.collectionId.name, 'Uncategorized');
});

test('watch progress, timestamped notes, and metadata fallback', async () => {
  const { agent } = await registerAgent('Learner', 'learner@example.com');

  // Metadata endpoint on unsupported domain returns manual mode gracefully
  const manualMeta = await agent.post('/api/videos/metadata').send({
    url: 'https://example.com/lectures/week-1',
  });
  assert.equal(manualMeta.status, 200);
  assert.equal(manualMeta.body.data.metadata.platform, 'other');
  assert.equal(manualMeta.body.data.metadata.metadataSupported, false);

  // Create video and test notes + progress
  const created = await agent.post('/api/videos').send({
    url: 'https://www.youtube.com/watch?v=9bZkp7q19f0',
    title: 'Database Indexing Explained',
    duration: 600,
  });
  const videoId = created.body.data.video._id;

  // Update position -> auto computes progress & moves to Currently Watching
  const progUpdate = await agent.patch(`/api/videos/${videoId}`).send({
    lastPositionSeconds: 150,
  });
  assert.equal(progUpdate.status, 200);
  assert.equal(progUpdate.body.data.video.progress, 25);
  assert.equal(progUpdate.body.data.video.watchStatus, 'Currently Watching');

  // Video originally saved without duration (e.g. oEmbed) receives duration from player during playback
  const noDurVideo = await agent.post('/api/videos').send({
    url: 'https://www.youtube.com/watch?v=jNQXAC9IVRw',
    title: 'Me at the zoo',
    duration: null,
  });
  const noDurId = noDurVideo.body.data.video._id;
  const playerSync = await agent.patch(`/api/videos/${noDurId}`).send({
    lastPositionSeconds: 9,
    duration: 18,
  });
  assert.equal(playerSync.status, 200);
  assert.equal(playerSync.body.data.video.duration, 18);
  assert.equal(playerSync.body.data.video.progress, 50);
  assert.equal(playerSync.body.data.video.watchStatus, 'Currently Watching');

  // Add note with timestamp
  const noteCreate = await agent.post(`/api/videos/${videoId}/notes`).send({
    content: 'B-Tree explanation starts here',
    timestampSeconds: 125,
  });
  assert.equal(noteCreate.status, 201);
  const noteId = noteCreate.body.data.note._id;
  assert.equal(noteCreate.body.data.note.timestampSeconds, 125);

  // Edit note
  const noteEdit = await agent.patch(`/api/videos/${videoId}/notes/${noteId}`).send({
    content: 'B-Tree & composite index explanation',
    timestampSeconds: 130,
  });
  assert.equal(noteEdit.status, 200);
  assert.equal(noteEdit.body.data.note.timestampSeconds, 130);

  // Delete note
  const noteDel = await agent.delete(`/api/videos/${videoId}/notes/${noteId}`);
  assert.equal(noteDel.status, 200);

  // Dashboard stats
  const stats = await agent.get('/api/videos/stats');
  assert.equal(stats.status, 200);
  assert.equal(stats.body.data.summary.totalVideos, 2);
  assert.equal(stats.body.data.summary.currentlyWatchingVideos, 2);

  // Accepts safe raster data URI thumbnail, rejects SVG data URI (XSS guard)
  const validRaster = await agent.patch(`/api/videos/${videoId}`).send({
    thumbnailUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
  });
  assert.equal(validRaster.status, 200);

  const invalidSvg = await agent.patch(`/api/videos/${videoId}`).send({
    thumbnailUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
  });
  assert.equal(invalidSvg.status, 400);
});
