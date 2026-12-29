// @flow
export default function CheckNodeEnv(expectedEnv: string) {
  if (!expectedEnv) {
    throw new Error('"expectedEnv" not set');
  }

  if (process.env.NODE_ENV !== expectedEnv) {
    const message = `"process.env.NODE_ENV" must be "${expectedEnv}" to use this webpack config`;
    console.log(`\u001B[1;97;41m${message}\u001B[0m`);
    process.exit(2);
  }
}
