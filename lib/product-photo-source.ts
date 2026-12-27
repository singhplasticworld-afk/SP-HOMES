import {productPhotos} from "./product-photos";
export function productPhoto(product:{code:string;photoId?:string|null}):{photo?:string;photoNote?:string}{
 if(product.photoId===null)return {};
 if(product.photoId)return {photo:"/api/product-photos/"+encodeURIComponent(product.photoId),photoNote:"Product photo"};
 return productPhotos[product.code]||{};
}