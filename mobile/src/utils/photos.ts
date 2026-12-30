import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import {fetch as expoFetch} from 'expo/fetch';
import {Platform} from 'react-native';
import type {UploadFile} from './upload';
export async function choosePhoto(camera:boolean):Promise<UploadFile|null>{
 const permission=camera?await ImagePicker.requestCameraPermissionsAsync():await ImagePicker.requestMediaLibraryPermissionsAsync();
 if(!permission.granted)throw Error('Allow camera or photo access to continue.');
 const result=camera?await ImagePicker.launchCameraAsync({mediaTypes:['images'],quality:.7}):await ImagePicker.launchImageLibraryAsync({mediaTypes:['images'],quality:.7});
 if(result.canceled)return null;
 // iPhones may return HEIC. The existing server only accepts genuine JPEG/PNG/WebP.
 const asset=result.assets[0];
 const actions:ImageManipulator.Action[]=Math.max(asset.width,asset.height)>1600?[{resize:asset.width>=asset.height?{width:1600}:{height:1600}}]:[];
 const image=await ImageManipulator.manipulateAsync(asset.uri,actions,{compress:.65,format:ImageManipulator.SaveFormat.JPEG});
 const preview=await (Platform.OS==='web'?fetch(image.uri):expoFetch(image.uri));
 if(!preview.ok||(await preview.blob()).size>2*1024*1024)throw Error('Photo is too large after compression. Choose a smaller image.');
 return {uri:image.uri,name:'sp-homes-'+Date.now()+'.jpg',mimeType:'image/jpeg'};
}