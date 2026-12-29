declare module '*' {
  declare module.exports: any;
}

declare module 'module' {
  declare module.exports: any;
}

declare module 'path' {
  declare module.exports: {
    dirname: (path: string) => string,
  };
}

declare var process: {
  env: {
    [string]: string | void,
  },
  exit: (code?: number) => empty,
};
