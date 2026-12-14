import {defineTool} from '@deepseek-ai/dsh-tools';
import {registerSkyForge} from './register.js';
export const name='skyforge';
export const inject=['tools','approval','skills','credentials'];
export function apply(ctx){registerSkyForge(ctx,defineTool);}
