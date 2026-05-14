import { Task, Project, ProjectMember } from '../models/index.js';
import { canAccessProject, canManageProject } from '../utils/projectAccess.js';

async function collectAccessibleTasks(userId, globalRole) {
  if (globalRole === 'admin') {
    return Task.find({}).populate('assignedTo', 'firstName lastName email');
  }

  const owned = await Project.find({ ownerId: userId });
  const memberRecords = await ProjectMember.find({ userId });
  const projectIdSet = new Set([
    ...owned.map((p) => p._id.toString()),
    ...memberRecords.map((m) => m.projectId.toString()),
  ]);

  const allTasks = [];
  for (const pid of projectIdSet) {
    const project = await Project.findById(pid);
    if (!project) continue;

    const membership = await ProjectMember.findOne({ projectId: pid, userId });
    const isOwner = project.ownerId.toString() === userId;
    const isProjectAdmin = membership?.role === 'admin';

    let projectTasks;
    if (isOwner || isProjectAdmin) {
      projectTasks = await Task.find({ projectId: pid }).populate(
        'assignedTo',
        'firstName lastName email',
      );
    } else {
      projectTasks = await Task.find({ projectId: pid, assignedTo: userId }).populate(
        'assignedTo',
        'firstName lastName email',
      );
    }
    allTasks.push(...projectTasks);
  }
  return allTasks;
}

export const createTask = async (req, res) => {
  try {
    const { projectId } = req.params;
    const { title, description, priority, dueDate, assignedTo } = req.body;

    const project = await Project.findById(projectId);

    if (!project) {
      return res.status(404).json({ message: 'Project not found' });
    }

    const hasAccess = await canAccessProject(project, req.user.id, req.user.role);
    if (!hasAccess) {
      return res.status(403).json({ message: 'Access denied' });
    }

    if (!(await canManageProject(project, req.user.id, req.user.role))) {
      return res.status(403).json({ message: 'Only project admins can create tasks' });
    }

    const task = await Task.create({
      title,
      description,
      projectId,
      priority: priority || 'medium',
      dueDate: dueDate ? new Date(dueDate) : null,
      assignedTo: assignedTo || null,
      createdBy: req.user.id,
    });

    res.status(201).json({
      message: 'Task created successfully',
      task,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error creating task', error: error.message });
  }
};

export const getProjectTasks = async (req, res) => {
  try {
    const { projectId } = req.params;

    const project = await Project.findById(projectId);

    if (!project) {
      return res.status(404).json({ message: 'Project not found' });
    }

    const isOwner = project.ownerId.toString() === req.user.id;

    const membership = await ProjectMember.findOne({
      projectId,
      userId: req.user.id,
    });

    const isProjectAdmin = membership?.role === 'admin';
    const hasAccess =
      isOwner ||
      !!membership ||
      req.user.role === 'admin';

    if (!hasAccess) {
      return res.status(403).json({ message: 'Access denied' });
    }

    let tasks;
    if (isOwner || isProjectAdmin || req.user.role === 'admin') {
      tasks = await Task.find({ projectId }).populate('assignedTo', 'firstName lastName email');
    } else {
      tasks = await Task.find({
        projectId,
        assignedTo: req.user.id,
      }).populate('assignedTo', 'firstName lastName email');
    }

    res.json({
      message: 'Tasks retrieved',
      tasks,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error retrieving tasks' });
  }
};

export const updateTask = async (req, res) => {
  try {
    const { taskId } = req.params;
    const { title, description, status, priority, dueDate, assignedTo } = req.body;

    const task = await Task.findById(taskId);

    if (!task) {
      return res.status(404).json({ message: 'Task not found' });
    }

    const project = await Project.findById(task.projectId);

    const hasAccess = await canAccessProject(project, req.user.id, req.user.role);
    if (!hasAccess) {
      return res.status(403).json({ message: 'Access denied' });
    }

    const canManage = await canManageProject(project, req.user.id, req.user.role);

    if (canManage) {
      task.title = title || task.title;
      task.description = description || task.description;
      task.status = status || task.status;
      task.priority = priority || task.priority;
      if (dueDate !== undefined) {
        task.dueDate = dueDate ? new Date(dueDate) : null;
      }
      if (assignedTo !== undefined) {
        task.assignedTo = assignedTo || null;
      }
    } else {
      if (!task.assignedTo || task.assignedTo.toString() !== req.user.id) {
        return res.status(403).json({ message: 'You can only update tasks assigned to you' });
      }
      const forbiddenKeys = ['title', 'description', 'priority', 'dueDate', 'assignedTo'];
      const attemptedForbidden = forbiddenKeys.filter((k) =>
        Object.prototype.hasOwnProperty.call(req.body, k),
      );
      if (attemptedForbidden.length > 0) {
        return res.status(403).json({
          message: 'Members may only update the status of tasks assigned to them',
        });
      }
      if (!status) {
        return res.status(400).json({ message: 'Status is required' });
      }
      task.status = status;
    }

    await task.save();

    const populated = await Task.findById(task._id).populate('assignedTo', 'firstName lastName email');

    res.json({
      message: 'Task updated successfully',
      task: populated,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error updating task' });
  }
};

export const deleteTask = async (req, res) => {
  try {
    const { taskId } = req.params;

    const task = await Task.findById(taskId);

    if (!task) {
      return res.status(404).json({ message: 'Task not found' });
    }

    const project = await Project.findById(task.projectId);

    const hasAccess = await canAccessProject(project, req.user.id, req.user.role);
    if (!hasAccess) {
      return res.status(403).json({ message: 'Access denied' });
    }

    if (!(await canManageProject(project, req.user.id, req.user.role))) {
      return res.status(403).json({ message: 'Only project admins can delete tasks' });
    }

    await Task.findByIdAndDelete(taskId);

    res.json({ message: 'Task deleted successfully' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error deleting task' });
  }
};

export const getTaskStats = async (req, res) => {
  try {
    const tasks = await collectAccessibleTasks(req.user.id, req.user.role);

    const stats = {
      total: tasks.length,
      todo: tasks.filter((t) => t.status === 'todo').length,
      inProgress: tasks.filter((t) => t.status === 'in_progress').length,
      completed: tasks.filter((t) => t.status === 'completed').length,
      overdue: tasks.filter(
        (t) => t.dueDate && new Date(t.dueDate) < new Date() && t.status !== 'completed',
      ).length,
    };

    const byUserMap = new Map();
    for (const t of tasks) {
      const assignee = t.assignedTo;
      const key = assignee?._id?.toString() || 'unassigned';
      const name = assignee
        ? `${assignee.firstName || ''} ${assignee.lastName || ''}`.trim() || assignee.email
        : 'Unassigned';
      const prev = byUserMap.get(key) || { userId: key === 'unassigned' ? null : key, name, count: 0 };
      prev.count += 1;
      byUserMap.set(key, prev);
    }

    const tasksByUser = Array.from(byUserMap.values()).sort((a, b) => b.count - a.count);

    res.json({
      message: 'Task statistics retrieved',
      stats,
      tasks,
      tasksByUser,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error retrieving task stats' });
  }
};
