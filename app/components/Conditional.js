// @flow

import type { Node } from 'react';

type ConditionalProps = {
  if: boolean,
  children?: Node,
};

const Conditional = (props: ConditionalProps): Node => !!props.if && props.children;

export default Conditional;
