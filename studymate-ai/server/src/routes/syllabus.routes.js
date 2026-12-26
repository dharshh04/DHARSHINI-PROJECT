import { Router } from 'express';
import * as subjects from '../controllers/subjects.controller.js';
import * as chapters from '../controllers/chapters.controller.js';
import * as topics from '../controllers/topics.controller.js';
import * as exams from '../controllers/exams.controller.js';
import { validate } from '../middleware/validate.js';
import { idParams } from '../validators/common.js';
import * as v from '../validators/syllabus.validators.js';

/** Builds a standard CRUD router for one syllabus resource. */
function crud(controller, { create, update, query }) {
  const r = Router();
  r.get('/', validate({ query }), controller.list);
  if (controller.getOne) r.get('/:id', validate({ params: idParams }), controller.getOne);
  r.post('/', validate({ body: create }), controller.create);
  r.put('/:id', validate({ params: idParams, body: update }), controller.update);
  r.delete('/:id', validate({ params: idParams }), controller.remove);
  return r;
}

export const subjectRoutes = crud(subjects, { create: v.subjectCreate, update: v.subjectUpdate });
export const chapterRoutes = crud(chapters, { create: v.chapterCreate, update: v.chapterUpdate, query: v.chapterQuery });
export const topicRoutes = crud(topics, { create: v.topicCreate, update: v.topicUpdate, query: v.topicQuery });
export const examRoutes = crud(exams, { create: v.examCreate, update: v.examUpdate, query: v.examQuery });
