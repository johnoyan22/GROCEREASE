import { useEffect, useState } from 'react';
import { getDeploymentContext } from '../services/api';

export default function DemoStatus() {
  const [demo,setDemo] = useState(false);
  useEffect(() => { let active = true; getDeploymentContext().then(data => { if (active) setDemo(data.demo === true); }).catch(() => {}); return () => { active = false; }; }, []);
  return demo ? <p className="border-b border-gray-200 bg-white px-4 py-1 text-center text-xs text-gray-600">Demo - simulated data</p> : null;
}
