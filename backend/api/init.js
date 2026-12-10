// Kept out of docs.html so the Content-Security-Policy can forbid inline scripts.
SwaggerUIBundle({
  url: "/openapi.yaml",
  dom_id: "#swagger-ui",
  // Do not send the specification to the online validator.
  validatorUrl: null,
});
