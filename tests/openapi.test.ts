import { describe, it, expect } from "vitest";
import { convertOpenApiText, formatGeneratedFile } from "../src/openapi.js";

const PETSTORE_YAML = `openapi: 3.0.3
info:
  title: Petstore
  version: 1.0.0
paths:
  /pets:
    get:
      operationId: listPets
      summary: List pets
      parameters:
        - name: limit
          in: query
          schema: { type: integer }
    post:
      operationId: createPet
      summary: Create a pet
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              properties:
                name: { type: string }
              required: [name]
  /pets/{id}:
    get:
      operationId: getPet
      summary: Get a pet by id
      parameters:
        - name: id
          in: path
          required: true
          schema: { type: string }
`;

const XQUIK_YAML = `openapi: 3.1.0
info:
  title: Xquik API
  version: "1.0"
servers:
  - url: https://xquik.com
components:
  securitySchemes:
    apiKey:
      type: apiKey
      in: header
      name: x-api-key
paths:
  /api/v1/x/tweets/search:
    get:
      operationId: searchTweets
      summary: Search X posts
      security:
        - apiKey: []
      parameters:
        - name: q
          in: query
          required: true
          schema: { type: string }
        - name: queryType
          in: query
          schema:
            type: string
            enum: [Latest, Top]
            default: Latest
        - name: limit
          in: query
          schema:
            type: integer
            minimum: 1
            maximum: 200
            default: 20
`;

describe("openapi → mcp", () => {
  it("converts every operation into a tool", () => {
    const c = convertOpenApiText(PETSTORE_YAML, ".yaml");
    expect(c.tools.length).toBe(3);
    const names = c.tools.map((t) => t.name).sort();
    expect(names).toEqual(["createpet", "getpet", "listpets"]);
  });

  it("extracts query parameters into inputSchema.properties", () => {
    const c = convertOpenApiText(PETSTORE_YAML, ".yaml");
    const list = c.tools.find((t) => t.name === "listpets");
    expect(list).toBeDefined();
    const schema = list!.inputSchema;
    expect((schema.properties as Record<string, unknown>).limit).toBeDefined();
  });

  it("marks path parameters as required even if the spec omits `required`", () => {
    const c = convertOpenApiText(PETSTORE_YAML, ".yaml");
    const get = c.tools.find((t) => t.name === "getpet");
    expect(get).toBeDefined();
    expect((get!.inputSchema.required as string[]).includes("id")).toBe(true);
  });

  it("reads requestBody.content.application/json as a body property", () => {
    const c = convertOpenApiText(PETSTORE_YAML, ".yaml");
    const post = c.tools.find((t) => t.name === "createpet");
    expect(post).toBeDefined();
    expect((post!.inputSchema.properties as Record<string, unknown>).body).toBeDefined();
    expect((post!.inputSchema.required as string[]).includes("body")).toBe(true);
  });

  it("handles a spec with no paths gracefully", () => {
    const c = convertOpenApiText("openapi: 3.0.3\ninfo: { title: X, version: 1 }\n", ".yaml");
    expect(c.tools).toEqual([]);
  });

  it("deduplicates tool names when operationIds collide", () => {
    const yaml = `openapi: 3.0.3
info: { title: X, version: 1 }
paths:
  /a:
    get:
      operationId: op
  /b:
    get:
      operationId: op
`;
    const c = convertOpenApiText(yaml, ".yaml");
    expect(c.tools.map((t) => t.name).sort()).toEqual(["op", "op_2"]);
  });

  it("parses JSON input when extension is .json", () => {
    const json = JSON.stringify({
      openapi: "3.0.3",
      info: { title: "X", version: "1" },
      paths: { "/x": { get: { operationId: "xGet" } } },
    });
    const c = convertOpenApiText(json, ".json");
    expect(c.tools[0].name).toBe("xget");
  });

  it("preserves Xquik search query parameter metadata", () => {
    const c = convertOpenApiText(XQUIK_YAML, ".yaml");
    const search = c.tools.find((t) => t.name === "searchtweets");
    expect(search).toBeDefined();
    const props = search!.inputSchema.properties as Record<string, Record<string, unknown>>;
    expect(search!.description).toBe("Search X posts");
    expect(search!.method).toBe("get");
    expect(search!.path).toBe("/api/v1/x/tweets/search");
    expect(search!.inputSchema.required as string[]).toContain("q");
    expect(props.queryType?.enum).toEqual(["Latest", "Top"]);
    expect(props.queryType?.default).toBe("Latest");
    expect(props.limit?.maximum).toBe(200);
  });

  it("formatGeneratedFile produces valid-looking TypeScript", () => {
    const c = convertOpenApiText(PETSTORE_YAML, ".yaml");
    const code = formatGeneratedFile(c);
    expect(code).toContain("export const tools: GeneratedTool[]");
    expect(code).toContain('"name": "listpets"');
  });
});
