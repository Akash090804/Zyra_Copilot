import { get_user_profile } from './src/tools/get_user_profile';
console.log(
  get_user_profile({})
);
import {
  update_roadmap_month,
  mutableRoadmap,
  resetRoadmap,
} from './src/tools/update_roadmap_month';

resetRoadmap();

console.log(
  update_roadmap_month({
    roadmap_id: mutableRoadmap.id,
    month: 4,
    title: 'MLOps Foundations',
    activities: ['mlops_intro'],
    confirmed: true,
  })
);