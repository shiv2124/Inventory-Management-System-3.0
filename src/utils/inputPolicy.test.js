import { spinnerMinimum, acceptsStockQuantity } from './numericInput.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {entityIssue,payloadIssue} from '../../functions/fieldPolicy.js';
import {validateEmail,validatePassword} from './validation.js';
import {formIssue} from './formValidation.js';

test('stock quantity entry is bounded and supports three decimal places', () => {
  for (const value of ['', '1', '100000', '12.345', '0.001']) assert.equal(acceptsStockQuantity(value), true);
  for (const value of ['100001', '999999999999999', '1e9', '-1', '1.2345']) assert.equal(acceptsStockQuantity(value), false);
});
test('text boundaries are shared by UI services and business endpoints',()=>{
 for(const [kind,max]of [['roles',40],['users',60],['categories',50],['brands',50],['products',100],['suppliers',100]]){assert.equal(entityIssue(kind,{name:'a'.repeat(max)}),'');assert.ok(entityIssue(kind,{name:'a'.repeat(max+1)}));}
 for(const value of [Infinity,NaN,1000001])assert.ok(payloadIssue({unitCost:value}));
 for(const value of ['700000000000000000000000','Infinity'])assert.ok(payloadIssue({quantity:value}));
 assert.equal(entityIssue('products',{name:'Milk',reorderLevel:0}),'');
 assert.ok(entityIssue('products',{name:'Milk',reorderLevel:10001}));
});
test('email and password reject malformed/oversized input before auth',()=>{
 for(const email of ['','a..b@example.com','.a@example.com','a@-host.com','a@host..com','a'.repeat(151)+'@test.com'])assert.equal(validateEmail(email).isValid,false);
 assert.equal(validateEmail('shop+qa@example.com').isValid,true);
 assert.equal(validatePassword('Abcd123!').isValid,true);
 assert.equal(validatePassword('a'.repeat(64)+'1!').isValid,false);
});

test('temporary passwords require length, both letter cases, a digit and a symbol', () => {
 for (const password of ['Aa1!xyz', 'abcdefgh1!', 'ABCDEFG1!', 'Abcdefg!', 'Abcdefg1']) {
  const result = validatePassword(password);
  assert.equal(result.isValid, false);
  assert.ok(result.message);
 }
 assert.equal(validatePassword('Abcdef1!').isValid, true);
 assert.match(validatePassword('abc').message, /uppercase letter/);
 assert.match(validatePassword('abc').message, /number/);
 assert.match(validatePassword('abc').message, /special character/);
 assert.equal(validatePassword('Abcdef1!', 'Abcdef1!').isValid, false);
});
test('form gate returns before I/O for required, numeric, pattern and length errors',()=>{
 let calls=0;
 const field=(props={})=>({type:'text',value:'',required:false,disabled:false,maxLength:40,min:'',max:'',step:'',pattern:'',getAttribute:()=>null,closest:()=>null,...props});
 const cases=[field({required:true}),field({value:'a'.repeat(41)}),field({type:'number',value:'100001',max:'100000',min:'1',step:'1'}),field({value:'987654321',pattern:'[0-9]{10}'}),field({type:'checkbox',required:true,checked:false})];
 for(const input of cases){const container={querySelectorAll:()=>[input]};if(!formIssue(container))calls++;assert.ok(formIssue(container));}
 assert.equal(calls,0);
 assert.equal(formIssue({querySelectorAll:()=>[field({value:'Valid'})]}),null);
});

test('whole-unit spinners preserve typed precision and original validation limits', () => {
  assert.equal(spinnerMinimum('', '0.01', 2), 1);
  assert.equal(spinnerMinimum('12.50', '0.01', 2), 0.5);
  assert.equal(spinnerMinimum('1.125', '0.001', 3), 0.125);
  const check = (value, precision) => formIssue({querySelectorAll: () => [{
    value, dataset: {min: '0.01', precision}, type: 'number', step: '1', min: '1',
    max: '100', getAttribute: () => 'Value'
  }]});
  assert.equal(check('0.50', '2'), null);
  assert.match(check('0', '2').message, /0.01/);
  assert.match(check('1.5', '0').message, /whole number/);
});
