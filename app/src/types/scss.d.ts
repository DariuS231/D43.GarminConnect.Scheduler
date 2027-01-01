// CSS modules: Parcel turns `*.module.scss` class names into an object of generated names.
declare module '*.module.scss' {
  const classes: { readonly [className: string]: string };
  export = classes;
}
