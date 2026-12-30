import * as SecureStore from 'expo-secure-store';
import {Platform} from 'react-native';
import type {Session} from './types';
const key='sp-homes-mobile-session';
let webSession:Session|null=null;
export async function loadSession():Promise<Session|null>{try{const raw=Platform.OS==='web'?(webSession?JSON.stringify(webSession):null):await SecureStore.getItemAsync(key);return raw?JSON.parse(raw) as Session:null}catch{return null}}
export async function saveSession(value:Session|null){if(Platform.OS==='web'){webSession=value;return}if(value)await SecureStore.setItemAsync(key,JSON.stringify(value));else await SecureStore.deleteItemAsync(key)}