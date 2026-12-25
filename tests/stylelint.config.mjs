export default {
  extends: ["stylelint-config-recommended-scss"],
  rules: {
    "media-feature-range-notation": "prefix",
    "property-disallowed-list": [["translate", "rotate", "scale"], { message: "Use transform: supported browsers lack the single properties." }],
    "selector-max-id": 0,
  },
};
