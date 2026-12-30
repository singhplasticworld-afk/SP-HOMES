// Report effective native Expo plugins without exposing config/env secrets.
import {execFileSync} from 'node:child_process';
const config=JSON.parse(execFileSync('npx',['expo','config','--json'],{cwd:'/app/mobile',encoding:'utf8'}));
console.log(JSON.stringify({plugins:config.plugins,cameraDescription:!!config.ios?.infoPlist?.NSCameraUsageDescription,androidCamera:config.android?.permissions?.includes('android.permission.CAMERA'),microphoneBlocked:config.android?.blockedPermissions?.includes('android.permission.RECORD_AUDIO')},null,2));