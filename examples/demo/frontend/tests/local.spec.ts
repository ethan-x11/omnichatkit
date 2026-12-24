import {createServer} from "node:http";
import {expect,test} from "@playwright/test";

test("local model discovery, streaming, generated interface and disconnect",async({page})=>{
  test.skip(!process.env.DEMO_URL,"Requires the local Next proxy and Python API");
  const server=createServer(async(request,response)=>{
    const chunks=[];
    for await(const chunk of request)chunks.push(chunk);
    const json=(value:unknown)=>{
      response.writeHead(200,{"Content-Type":"application/json"});
      response.end(JSON.stringify(value));
    };
    if(request.url==="/v1/models")return json({object:"list",data:[{id:"test-model",object:"model"}]});
    const body=JSON.parse(Buffer.concat(chunks).toString());
    if(body.stream){
      response.writeHead(200,{"Content-Type":"text/event-stream"});
      response.end('data: {"id":"x","object":"chat.completion.chunk","choices":[{"index":0,"delta":{"content":"Streaming through Python"}}]}\n\ndata: [DONE]\n\n');
    }else{
      const content=JSON.stringify([{version:"1.0",createSurface:{surfaceId:"test",components:[
        {id:"root",component:"Text",text:"Generated card from the test model"}
      ]}}]);
      json({id:"x",object:"chat.completion",choices:[{index:0,message:{role:"assistant",content}}]});
    }
  });
  await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve));
  try{
    const address=server.address();
    if(!address||typeof address==="string")throw Error("Missing test server");
    await page.goto("/demo");
    await page.getByRole("button",{name:"Connect model"}).click();
    await page.getByLabel("Base URL").fill("http://127.0.0.1:"+address.port+"/v1");
    await page.getByRole("button",{name:"Discover"}).click();
    await expect(page.getByLabel("Model ID")).toHaveValue("test-model");
    await page.getByRole("button",{name:"Connect",exact:true}).click();
    await expect(page.locator(".notice")).toContainText("Live");
    await page.getByRole("button",{name:"Streaming",exact:true}).click();
    await expect(page.locator(".chat")).toContainText("Streaming through Python");
    await page.getByRole("button",{name:"Form",exact:true}).click();
    await expect(page.locator(".chat")).toContainText("Generated card from the test model");
    await page.getByRole("button",{name:"Model settings"}).click();
    await page.getByRole("button",{name:"Disconnect"}).click();
    await expect(page.locator(".notice")).toContainText("Mock mode");
  }finally{server.close()}
});
