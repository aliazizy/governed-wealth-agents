import {scryptSync,randomBytes,timingSafeEqual} from 'node:crypto';
export function hashPassword(password){const salt=randomBytes(16).toString('hex');return `${salt}:${scryptSync(password,salt,64).toString('hex')}`}
export function verifyPassword(password,hash){const [salt,digest]=hash.split(':');const actual=scryptSync(password,salt,64);const expected=Buffer.from(digest,'hex');return actual.length===expected.length&&timingSafeEqual(actual,expected)}
export function cleanUser(user){const {passwordHash,...rest}=user;return rest}
export function validPassword(password){return typeof password==='string'&&password.length>=12&&password.length<=200}
