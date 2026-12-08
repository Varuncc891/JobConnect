import { Request, Response } from 'express';
import { IUser } from '../models/user.model';

interface AuthRequest extends Request {
  user?: IUser;
}

// Active SSE connections grouped by employer ID.
export const activeConnections = new Map<string, Set<Response>>();

const sendEvent = (res: Response, data: any): void => {
  res.write(`data: ${JSON.stringify(data)}\n\n`);
};

export const handleSSEConnection = async (req: AuthRequest, res: Response) => {
  try {
    const user = req.user;

    if (!user) {
      res.status(401).json({ message: 'Unauthorized' });
      return;
    }

    if (user.role !== 'Employer') {
      res.status(403).json({ message: 'Only employers can receive real-time updates' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('Access-Control-Allow-Origin', process.env.FRONTEND_URL!);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.flushHeaders();

    sendEvent(res, {
      type: 'CONNECTED',
      message: 'Connected to real-time updates',
      timestamp: new Date().toISOString(),
    });

    const keepAliveInterval = setInterval(() => {
      res.write(':keepalive\n\n');
    }, 30000);

    const employerId = user._id.toString();
    const connections = activeConnections.get(employerId) || new Set<Response>();
    connections.add(res);
    activeConnections.set(employerId, connections);

    console.log(`Employer connected: ${user.email} (${employerId}) | Active: ${getActiveConnectionCount()}`);

    req.on('close', () => {
      clearInterval(keepAliveInterval);
      connections.delete(res);
      if (connections.size === 0) activeConnections.delete(employerId);
      console.log(`Employer disconnected: ${user.email} | Active: ${getActiveConnectionCount()}`);
    });
  } catch (error) {
    console.error('SSE Connection Error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

export const notifyEmployer = (employerId: string, data: any): boolean => {
  const connections = activeConnections.get(employerId);

  if (!connections?.size) return false;

  let sent = false;
  for (const res of connections) {
    try {
      sendEvent(res, data);
      sent = true;
    } catch (error) {
      console.error(`Failed to send notification to ${employerId}:`, error);
      connections.delete(res);
    }
  }

  if (connections.size === 0) activeConnections.delete(employerId);
  return sent;
};

export const notifyMultipleEmployers = (employerIds: string[], data: any): void => {
  employerIds.forEach((id) => notifyEmployer(id, data));
};

export const getActiveConnectionCount = (): number =>
  Array.from(activeConnections.values()).reduce((count, connections) => count + connections.size, 0);

export const isEmployerOnline = (employerId: string): boolean => activeConnections.has(employerId);

export const disconnectAll = (): void => {
  activeConnections.clear();
};
