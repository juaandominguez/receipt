import { greet } from '../src/greeter.js';

if (greet('Receipt') !== 'Hello, Receipt!') {
  throw new Error('Unexpected greeting');
}
