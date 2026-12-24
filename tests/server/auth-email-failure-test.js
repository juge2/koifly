import { expect } from 'chai';
import Sinon from 'sinon';
import nodeMailer from 'nodemailer';
import BcryptPromise from '../../src/utils/bcrypt-promise';
import changePasswordHandler from '../../src/server/handlers/change-password-handler';
import Pilot from '../../src/orm/models/pilots';
import signupHandler from '../../src/server/handlers/signup-handler';


function stubMailFailure() {
  Sinon.stub(nodeMailer, 'createTransport').returns({
    sendMail(message, callback) {
      callback(new Error('SMTP unavailable'));
    }
  });
}


describe('auth handlers when sending email fails', () => {
  afterEach(() => {
    Sinon.restore();
  });

  it('signup still returns the new pilot and sets the auth cookie', async () => {
    Sinon.stub(BcryptPromise, 'hash').resolves('hashed-password');
    const pilot = {
      id: 12,
      email: 'new@example.com',
      userName: null,
      password: 'hashed-password',
      initialFlightNum: 0,
      initialAirtime: 0,
      isActivated: false,
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      get(key) {
        return this[key];
      }
    };
    pilot.update = Sinon.stub().callsFake(changes => {
      Object.assign(pilot, changes);
      return Promise.resolve(pilot);
    });
    const createStub = Sinon.stub(Pilot, 'create').resolves(pilot);
    stubMailFailure();
    const consoleError = Sinon.stub(console, 'error');
    const cookieAuth = { set: Sinon.spy() };
    const request = {
      payload: {
        email: 'new@example.com',
        password: 'secret',
        isSubscribed: false
      },
      cookieAuth
    };

    const result = await signupHandler(request);

    expect(result.error).to.equal(undefined);
    expect(result.email).to.equal('new@example.com');
    expect(createStub.calledOnce).to.equal(true);
    expect(cookieAuth.set.calledOnce).to.equal(true);
    expect(consoleError.calledOnce).to.equal(true);
    expect(pilot.update.calledOnce).to.equal(true);
  });

  it('password change still succeeds and sets the auth cookie', async () => {
    const pilot = {
      id: 7,
      email: 'pilot@example.com',
      password: 'old-hash',
      isActivated: true
    };
    pilot.update = Sinon.stub().callsFake(changes => {
      Object.assign(pilot, changes);
      return Promise.resolve(pilot);
    });
    Sinon.stub(Pilot, 'findByPk').resolves(pilot);
    Sinon.stub(BcryptPromise, 'compare').resolves();
    Sinon.stub(BcryptPromise, 'hash').resolves('new-hash');
    stubMailFailure();
    const consoleError = Sinon.stub(console, 'error');
    const cookieAuth = { set: Sinon.spy() };
    const request = {
      auth: { credentials: { userId: 7 } },
      payload: {
        pilotId: 7,
        currentPassword: 'old-password',
        nextPassword: 'new-password'
      },
      cookieAuth
    };

    const result = await changePasswordHandler(request);

    expect(result.error).to.equal(undefined);
    expect(result).to.equal(JSON.stringify('success'));
    expect(pilot.update.calledTwice).to.equal(true);
    expect(pilot.update.firstCall.args[0]).to.deep.equal({ password: 'new-hash' });
    expect(cookieAuth.set.calledOnce).to.equal(true);
    expect(consoleError.calledOnce).to.equal(true);
  });
});
