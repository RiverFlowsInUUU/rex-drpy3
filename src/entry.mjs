// esbuild entry: bundle drpy3 (dist, peer chain + core-lite) + htmlParser(rex) into a single IIFE `REXDRPY3`.
import {Runtime, exposeRuntimeGlobals, VERSION} from '../drpy3/dist/drpy3.js';
import * as core from '../drpy3/dist/drpy-core-lite.min.js';
import {jsoup, setHtmlLoader, jsonpath} from './rex-htmlparser.js';
export {Runtime, exposeRuntimeGlobals, VERSION, core, jsoup, setHtmlLoader, jsonpath};
