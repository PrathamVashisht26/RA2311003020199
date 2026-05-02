import { env } from '../config/env';
import { Log } from '../../../logging_middleware';

interface Depot {
  id: string;
  name: string;
  mechanicHours: number;
}

interface VehicleTask {
  id: string;
  depotId: string;
  name: string;
  hoursRequired: number;
  impactScore: number;
}

interface DepotSchedule {
  depotId: string;
  depotName: string;
  scheduledTasks: Omit<VehicleTask, 'depotId'>[];
  totalImpact: number;
  hoursUsed: number;
  hoursAvailable: number;
}

async function fetchJSON<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    headers: {
      'Authorization': `Bearer ${env.API_BEARER_TOKEN || ''}`
    }
  });
  if (!res.ok) throw new Error(`Upstream ${res.status}: ${url}`);
  return res.json() as Promise<T>;
}

function selectTasks(tasks: VehicleTask[], capacity: number): VehicleTask[] {
  const sorted = [...tasks].sort(
    (a, b) => b.impactScore / b.hoursRequired - a.impactScore / a.hoursRequired
  );

  const selected: VehicleTask[] = [];
  let remaining = capacity;

  for (const task of sorted) {
    if (task.hoursRequired <= remaining) {
      selected.push(task);
      remaining -= task.hoursRequired;
      if (remaining === 0) break;
    }
  }

  return selected;
}

export async function buildMaintenanceSchedule(): Promise<DepotSchedule[]> {
  const [depots, tasks] = await Promise.all([
    fetchJSON<Depot[]>(env.DEPOT_API_URL),
    fetchJSON<VehicleTask[]>(env.VEHICLE_API_URL),
  ]);

  Log('backend', 'info', 'service', `Fetched ${depots.length} depots, ${tasks.length} tasks`);

  const tasksByDepot = new Map<string, VehicleTask[]>();
  for (const t of tasks) {
    const bucket = tasksByDepot.get(t.depotId) ?? [];
    bucket.push(t);
    tasksByDepot.set(t.depotId, bucket);
  }

  return depots.map((depot) => {
    const candidates = tasksByDepot.get(depot.id) ?? [];
    const scheduled = selectTasks(candidates, depot.mechanicHours);

    const totalImpact = scheduled.reduce((s, t) => s + t.impactScore, 0);
    const hoursUsed = scheduled.reduce((s, t) => s + t.hoursRequired, 0);

    Log(
      'backend',
      'info',
      'service',
      `Depot ${depot.id}: ${scheduled.length} tasks scheduled, impact ${totalImpact}`
    );

    return {
      depotId: depot.id,
      depotName: depot.name,
      scheduledTasks: scheduled.map(({ depotId: _, ...rest }) => rest),
      totalImpact,
      hoursUsed,
      hoursAvailable: depot.mechanicHours,
    };
  });
}
