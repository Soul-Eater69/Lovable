/**
 * Project endpoint integration tests.
 */

'use strict';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret';
process.env.DB_PATH = ':memory:';

const request = require('supertest');
const createApp = require('../src/app');
const { initDatabase } = require('../src/config/database');

let app;
let authToken;

beforeAll(async () => {
  initDatabase();
  app = createApp();

  // Register a test user
  const res = await request(app)
    .post('/api/auth/register')
    .send({ email: 'proj@example.com', username: 'projuser', password: 'password123' });
  authToken = res.body.data.token;
});

describe('POST /api/projects', () => {
  it('creates a project and returns metadata', async () => {
    const res = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ name: 'Test App', description: 'A test project', framework: 'html' });

    expect(res.status).toBe(201);
    expect(res.body.data.project.name).toBe('Test App');
    expect(res.body.data.project.framework).toBe('html');
    expect(res.body.data.project.id).toBeDefined();
  });

  it('requires authentication', async () => {
    const res = await request(app)
      .post('/api/projects')
      .send({ name: 'No Auth' });
    expect(res.status).toBe(401);
  });

  it('rejects empty project name', async () => {
    const res = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ name: '' });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/projects', () => {
  it('lists user projects', async () => {
    const res = await request(app)
      .get('/api/projects')
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data.projects)).toBe(true);
  });
});

describe('GET /api/projects/:id', () => {
  let projectId;

  beforeAll(async () => {
    const res = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ name: 'Get Test', framework: 'html' });
    projectId = res.body.data.project.id;
  });

  it('returns the project', async () => {
    const res = await request(app)
      .get(`/api/projects/${projectId}`)
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.project.id).toBe(projectId);
  });

  it('returns 404 for non-existent project', async () => {
    const res = await request(app)
      .get('/api/projects/00000000-0000-0000-0000-000000000000')
      .set('Authorization', `Bearer ${authToken}`);
    expect(res.status).toBe(404);
  });
});

describe('DELETE /api/projects/:id', () => {
  it('soft-deletes a project', async () => {
    const create = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ name: 'To Delete', framework: 'html' });
    const id = create.body.data.project.id;

    const del = await request(app)
      .delete(`/api/projects/${id}`)
      .set('Authorization', `Bearer ${authToken}`);
    expect(del.status).toBe(200);

    // Should no longer be accessible
    const get = await request(app)
      .get(`/api/projects/${id}`)
      .set('Authorization', `Bearer ${authToken}`);
    expect(get.status).toBe(404);
  });
});
