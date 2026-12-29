/* eslint global-require: off */

const developmentEnvironments = ['development', 'test'];

const productionPlugins = [
  require('babel-plugin-dev-expression'),

  // Keep the existing React production optimisations.
  require('@babel/plugin-transform-react-constant-elements'),
  require('@babel/plugin-transform-react-inline-elements'),
  require('babel-plugin-transform-react-remove-prop-types')
];

module.exports = api => {
  const development = api.env(developmentEnvironments);

  return {
    assumptions: {
      // Preserve the previous class-properties plugin's loose assignment mode.
      setPublicClassFields: true
    },
    presets: [
      [
        require('@babel/preset-env'),
        {
          targets: { safari: '17' }
        }
      ],
      require('@babel/preset-flow'),
      [require('@babel/preset-react'), { development }]
    ],
    plugins: [
      // Class fields are standardized and included in preset-env; keep this
      // transform explicit to preserve the original loose class-field output.
      require('@babel/plugin-transform-class-properties'),
      ...(!development ? productionPlugins : [])
    ]
  };
};
