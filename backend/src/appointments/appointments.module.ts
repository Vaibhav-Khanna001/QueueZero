import { Module } from '@nestjs/common';
import { AppointmentsController } from './appointments.controller.js';
import { AppointmentsService } from './appointments.service.js';
import { PatientsController } from './patients.controller.js';

@Module({
  controllers: [AppointmentsController, PatientsController],
  providers: [AppointmentsService],
})
export class AppointmentsModule {}
