import { ProjectMember } from '../models/index.js';

export async function findMembership(projectId, userId) {
  return ProjectMember.findOne({ projectId, userId });
}

export async function canManageProject(project, userId, globalRole) {
  if (!project) return false;
  if (globalRole === 'admin') return true;
  if (project.ownerId.toString() === userId) return true;
  const m = await findMembership(project._id, userId);
  return m?.role === 'admin';
}

export async function canAccessProject(project, userId, globalRole) {
  if (!project) return false;
  if (globalRole === 'admin') return true;
  if (project.ownerId.toString() === userId) return true;
  const m = await findMembership(project._id, userId);
  return !!m;
}

/** Assignment §5: Admin = manage tasks & users; Member = assigned tasks only. Maps to JWT + ProjectMember. */
export async function getRoleInProject(project, userId, globalRole) {
  if (!project) return 'member';
  if (globalRole === 'admin') return 'admin';
  if (project.ownerId.toString() === userId) return 'admin';
  const m = await findMembership(project._id, userId);
  if (m?.role === 'admin') return 'admin';
  return 'member';
}
